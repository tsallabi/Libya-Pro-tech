import { PLANS, SUB, type PlanId } from '../lib/plans';
import { me, DOWN } from './chat';
import { confirmPaid } from './pay';
import { people } from './register';
import { reply, sameSite, visitor, type Ctx, type Db } from './db';
import { CAPS, caps, cycleStart, dayKey, type Caps } from './limits';

const DAY = 86_400_000;
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // دون 0/O و1/I
export const newCode = (): string =>
  'AI-' + [...crypto.getRandomValues(new Uint8Array(12))].map((b) => ABC[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
export const str = (v: unknown, n: number): string => (typeof v === 'string' ? v.trim().slice(0, n) : '');
export const isPlan = (v: unknown): v is PlanId => typeof v === 'string' && v in PLANS;

export async function body(req: Request): Promise<Record<string, unknown>> {
  const v: unknown = await req.json().catch(() => null);
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
}

export async function createSub(db: Db, s: { plan: PlanId; name: string; phone: string; amount: number; by: string }, now = Date.now()): Promise<string> {
  const code = newCode();
  await db
    .prepare('INSERT INTO ai_subs (ts, code, name, phone, plan, amount, starts, ends, paid_by) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(now, code, s.name, s.phone, s.plan, s.amount, now, now + PLANS[s.plan].days * DAY, s.by)
    .run();
  return code;
}

/** تفعيل رمز الاشتراك على هذا الجهاز، أو فصله عنه بـ { off: true }. */
export async function activate(ctx: Ctx): Promise<Response> {
  const { request, env } = ctx;
  if (!sameSite(request)) return reply({ error: 'افتح الصفحة من الموقع.' }, 403);
  const b = await body(request);
  const v = visitor(request);
  const now = Date.now();
  try {
    if (b.off === true) await env.DB.prepare('DELETE FROM ai_devices WHERE uid = ?').bind(v.uid).run();
    else {
      const raw = str(b.code, 40).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^AI/, '');
      const code = `AI-${raw.replace(/(.{4})(?=.)/g, '$1-')}`;
      const s = await env.DB.prepare('SELECT id, ends, status FROM ai_subs WHERE code = ?').bind(code).first<{ id: number; ends: number; status: string }>();
      if (!s || s.status !== 'active') return reply({ error: 'الرمز غير صحيح. راجع الحروف والأرقام.' }, 404);
      if (s.ends <= now) return reply({ error: 'انتهت مدة هذا الاشتراك.' }, 410);
      const r = await env.DB
        .prepare('INSERT INTO ai_devices (uid, sub_id, ts) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM ai_devices WHERE sub_id = ?2 AND uid != ?1) < ?4 ON CONFLICT(uid) DO UPDATE SET sub_id = ?2, ts = ?3')
        .bind(v.uid, s.id, now, SUB.devices)
        .run();
      if (!r.meta.changes) return reply({ error: 'الاشتراك مفعّل على جهازين. افصله من أحدهما في «حسابي» أولاً.' }, 409);
    }
  } catch (e) {
    console.error('ai/activate', e);
    return reply({ error: DOWN }, 503);
  }
  const h = new Headers(request.headers);
  h.set('cookie', `lp_ai=${v.uid}`);
  const res = await me({ ...ctx, request: new Request(request.url, { headers: h }) });
  for (const [k, x] of Object.entries(v.headers)) res.headers.set(k, x);
  return res;
}

/* لوحة الإدارة: يحميها functions/api/admin/_middleware.js */
export async function adminGet({ env }: Ctx): Promise<Response> {
  const now = Date.now();
  const c = await caps(env.DB);
  const from = cycleStart(now, c.ai_cycle_day);
  const spend = await env.DB
    .prepare('SELECT pool, SUM(micro) micro, SUM(n) n, SUM(CASE WHEN day = ? THEN micro ELSE 0 END) today, SUM(CASE WHEN day = ? THEN n ELSE 0 END) today_n FROM ai_spend WHERE day >= ? GROUP BY pool')
    .bind(dayKey(now), dayKey(now), from)
    .all<Record<string, string | number>>();
  const subs = await env.DB
    .prepare('SELECT s.*, (SELECT COUNT(*) FROM ai_devices d WHERE d.sub_id = s.id) devices FROM ai_subs s ORDER BY s.id DESC LIMIT 500')
    .all<Record<string, string | number | null>>();
  const orders = await env.DB.prepare("SELECT id, ts, name, phone, plan, amount, method, status, note FROM ai_orders WHERE status != 'paid' ORDER BY ts DESC LIMIT 30").all<Record<string, string | number | null>>();
  return reply({ people: await people(env.DB), orders: orders.results, live: !!env.ANTHROPIC_API_KEY, from, caps: c, spend: spend.results, subs: subs.results, plans: PLANS, now });
}

export async function adminPost({ request, env }: Ctx): Promise<Response> {
  const b = await body(request);
  const id = Number(b.id) || 0;
  if (b.action === 'caps') {
    const next: [keyof Caps, number][] = [];
    for (const k of Object.keys(CAPS) as (keyof Caps)[]) {
      const n = Number(b[k]);
      const ok = k === 'ai_sales' ? n === 0 || n === 1 : b[k] !== '' && b[k] != null && Number.isFinite(n) && (k === 'ai_cycle_day' ? Number.isInteger(n) && n >= 1 && n <= 31 : n >= 0 && n <= 5000);
      if (!ok) return reply({ error: k === 'ai_cycle_day' ? 'يوم التجديد من 1 إلى 31.' : 'السقف رقم من 0 إلى 5000.' }, 400);
      next.push([k, n]);
    }
    for (const [k, n] of next)
      await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(n)).run();
    return reply({ ok: true });
  }
  if (b.action === 'create') {
    const name = str(b.name, 120);
    if (!isPlan(b.plan) || !name) return reply({ error: 'اكتب الاسم واختر المدة.' }, 400);
    const amount = b.amount === '' || b.amount == null ? PLANS[b.plan].lyd : Number(b.amount);
    if (!Number.isFinite(amount) || amount < 0) return reply({ error: 'المبلغ غير صحيح.' }, 400);
    return reply({ ok: true, code: await createSub(env.DB, { plan: b.plan, name, phone: str(b.phone, 40), amount, by: 'admin' }) });
  }
  if (b.action === 'forget') {
    await env.DB.prepare('DELETE FROM ai_users WHERE phone = ?').bind(str(b.id, 30)).run();
    return reply({ ok: true });
  }
  if (b.action === 'paid') return (await confirmPaid(env.DB, str(b.id, 40), 'admin')) ? reply({ ok: true }) : reply({ error: 'الطلب مدفوع من قبل أو غير موجود.' }, 409);
  if (b.action === 'cancel' || b.action === 'resume')
    await env.DB.prepare('UPDATE ai_subs SET status = ? WHERE id = ?').bind(b.action === 'cancel' ? 'cancelled' : 'active', id).run();
  else if (b.action === 'devices') await env.DB.prepare('DELETE FROM ai_devices WHERE sub_id = ?').bind(id).run();
  else return reply({ error: 'طلب غير معروف.' }, 400);
  return reply({ ok: true });
}
