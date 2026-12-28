import { demoProvider, type ChatTurn } from '../lib/provider';

const MAX_CHARS = 4000;
const MAX_TURNS = 40;
const fail = (error: string, status: number) => Response.json({ error }, { status });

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

export async function chat(req: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    const v: unknown = await req.json();
    if (typeof v !== 'object' || v === null) throw new Error('not an object');
    body = v as Record<string, unknown>;
  } catch {
    return fail('تعذّر قراءة الرسالة.', 400);
  }
  const messages = turns(body.messages);
  if (!messages) return fail('الرسالة فارغة أو أطول من المسموح.', 400);

  const stop = new AbortController();
  req.signal.addEventListener('abort', () => stop.abort());
  const enc = new TextEncoder();
  const it = demoProvider
    .stream({ messages, lesson: typeof body.lesson === 'string' ? body.lesson : null }, stop.signal)
    [Symbol.asyncIterator]();
  const stream = new ReadableStream<Uint8Array>({
    async pull(c) {
      const r = await it.next();
      if (r.done) c.close();
      else c.enqueue(enc.encode(r.value));
    },
    cancel: () => stop.abort(),
  });
  return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
