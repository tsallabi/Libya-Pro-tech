import type { Tier } from '../lib/plans';
import { demo, type ChatTurn } from '../lib/provider';
import { claude, worst } from './claude';
import { reply, sameSite, visitor, type Ctx } from './db';
import { dayKey, hold, quota, settle, whoIs, why } from './limits';

const MAX_CHARS = 4000;
const MAX_TURNS = 40;
const fail = (error: string, status: number, code = 'error') => reply({ error, code }, status);
export const DOWN = 'الخدمة لا ترد الآن. حاول بعد قليل.';

function turns(v: unknown): ChatTurn[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_TURNS) return null;
  const out: ChatTurn[] = [];
  for (const m of v as unknown[]) {
    if (typeof m !== 'object' || m === null) return null;
    const { role, content } = m as Record<string, unknown>;
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || !content.trim()) return null;
    if (role === 'user' && content.length > MAX_CHARS) return null;
    out.push({ role, content });
  }
  return out.at(-1)?.role === 'user' ? out : null;
}

/** بصمة يومية لعنوان الشبكة: لا يُحفظ العنوان نفسه. */
export async function ipHash(req: Request, now: number): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? '';
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|${dayKey(now)}`));
  return [...new Uint8Array(h, 0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function me({ request, env }: Ctx): Promise<Response> {
  const v = visitor(request);
  const now = Date.now();
  try {
    return reply(await quota(env.DB, await whoIs(env.DB, v.uid, await ipHash(request, now), now), !!env.ANTHROPIC_API_KEY, now), 200, v.headers);
  } catch (e) {
    console.error('ai/me', e);
    return fail(DOWN, 503);
  }
}

export async function chat({ request, env, waitUntil }: Ctx): Promise<Response> {
  if (!sameSite(request)) return fail('افتح الدردشة من الموقع.', 403);
  let body: Record<string, unknown>;
  try {
    const v: unknown = await request.json();
    if (typeof v !== 'object' || v === null) throw new Error('not an object');
    body = v as Record<string, unknown>;
  } catch {
    return fail('تعذّر قراءة الرسالة.', 400);
  }
  const messages = turns(body.messages);
  if (!messages) return fail('الرسالة فارغة أو أطول من المسموح.', 400);
  const req = { messages, lesson: typeof body.lesson === 'string' ? body.lesson : null };
  const tier: Tier = body.tier === 'adv' ? 'adv' : 'basic';
  const live = !!env.ANTHROPIC_API_KEY;
  const v = visitor(request);
  const now = Date.now();

  let id: number;
  try {
    const w = await whoIs(env.DB, v.uid, await ipHash(request, now), now);
    const h = await hold(env.DB, w, tier, live ? worst(req, tier) : 0, now);
    if ('refused' in h) return reply({ error: why(h.refused, w), code: 'limit' }, 429, v.headers);
    id = h.id;
  } catch (e) {
    // دون عدّاد لا يوجد سقف، لذلك لا نرسل شيئاً إلى Claude.
    console.error('ai/chat hold', e);
    return fail(DOWN, 503);
  }

  const stop = new AbortController();
  request.signal.addEventListener('abort', () => stop.abort());
  let micro: number | null = live ? null : 0;
  let closed = false;
  const close = (status: 'ok' | 'failed') => {
    if (closed) return;
    closed = true;
    waitUntil(settle(env.DB, id, status, micro).catch((e: unknown) => console.error('ai/chat settle', e)));
  };
  const it = live ? claude(req, tier, env, stop.signal, (m) => { micro = m; }) : demo(req, stop.signal);

  // ننتظر أول كلمة قبل فتح الرد، فيصل الخطأ المبكر برسالة واضحة ولا يُحسب على المستخدم.
  let head: IteratorResult<string>;
  try {
    head = await it.next();
    if (head.done) throw new Error('empty reply');
  } catch (e) {
    console.error('ai/chat start', e);
    if (!stop.signal.aborted && isRejected(e)) micro = 0;
    close(stop.signal.aborted ? 'ok' : 'failed');
    return fail(DOWN, 502);
  }
  const enc = new TextEncoder();
  let next: IteratorResult<string> | null = head;
  const stream = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const r = next ?? (await it.next());
        next = null;
        if (!r.done) return c.enqueue(enc.encode(r.value));
        close('ok');
        c.close();
      } catch (e) {
        console.error('ai/chat stream', e);
        close(stop.signal.aborted ? 'ok' : 'failed');
        c.error(e);
      }
    },
    cancel() {
      stop.abort();
      close('ok');
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...v.headers } });
}

/** رفض Claude الطلب برمز HTTP قبل التوليد، فلا تكلفة عليه. */
const isRejected = (e: unknown): boolean => typeof e === 'object' && e !== null && typeof (e as { status?: unknown }).status === 'number';
