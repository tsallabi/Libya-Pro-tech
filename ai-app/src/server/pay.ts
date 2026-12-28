/** الاشتراك والدفع عبر ماي باي. الإشعار الموقّع أو تأكيد المدير وحدهما يثبتان الدفع. */
import { config, createPayment, libyanPhone, signatureOk, verdict } from '../../../functions/_mypay.js';
import { PLANS, SUB, type PlanId } from '../lib/plans';
import { DOWN, ipHash } from './chat';
import { reply, sameSite, visitor, type Ctx, type Db } from './db';
import { caps } from './limits';
import { body, isPlan, newCode, str } from './subs';

const DAY = 86_400_000;
const UID_ORDERS = 10;
const IP_ORDERS = 40;
type Order = { id: string; uid: string; plan: PlanId; status: string; sub_id: number | null; amount: number };

/**
 * يفعّل الطلب مرة واحدة مهما تكرر الإشعار: كل أمر يشترط أن الطلب لم يُدفع بعد، والأوامر تُنفَّذ معاً.
 * التجديد يمدّد الاشتراك نفسه، فيبقى الرمز والأجهزة كما هي.
 */
export async function confirmPaid(db: Db, id: string, by: 'mypay' | 'admin', now = Date.now()): Promise<boolean> {
  const o = await db.prepare("SELECT * FROM ai_orders WHERE id = ? AND status != 'paid'").bind(id).first<Order>();
  if (!o || !isPlan(o.plan)) return false;
  const ms = PLANS[o.plan].days * DAY;
  const code = newCode();
  const open = "(SELECT 1 FROM ai_orders WHERE id = ? AND status != 'paid')";
  await db.batch([
    db.prepare(`UPDATE ai_subs SET starts = CASE WHEN ends < ? THEN ? ELSE starts END, ends = MAX(ends, ?) + ?, plan = ?, amount = COALESCE(amount, 0) + ?, status = 'active' WHERE id = ? AND EXISTS ${open}`)
      .bind(now, now, now, ms, o.plan, o.amount, o.sub_id, id),
    db.prepare(`INSERT INTO ai_subs (ts, code, name, phone, plan, amount, starts, ends, paid_by) SELECT ?, ?, name, phone, plan, amount, ?, ?, ? FROM ai_orders WHERE id = ? AND status != 'paid' AND sub_id IS NULL`)
      .bind(now, code, now, now + ms, by, id),
    db.prepare("UPDATE ai_orders SET status = 'paid', sub_id = COALESCE(sub_id, (SELECT id FROM ai_subs WHERE code = ?)) WHERE id = ? AND status != 'paid'").bind(code, id),
    db.prepare(`INSERT INTO ai_devices (uid, sub_id, ts) SELECT o.uid, o.sub_id, ? FROM ai_orders o WHERE o.id = ? AND o.sub_id IS NOT NULL
      AND (SELECT COUNT(*) FROM ai_devices d WHERE d.sub_id = o.sub_id AND d.uid != o.uid) < ? ON CONFLICT(uid) DO UPDATE SET sub_id = excluded.sub_id, ts = excluded.ts`)
      .bind(now, id, SUB.devices),
  ]);
  return true;
}

export async function payNew({ request, env }: Ctx): Promise<Response> {
  if (!sameSite(request)) return reply({ error: 'افتح الصفحة من الموقع.' }, 403);
  const b = await body(request);
  const name = str(b.name, 120);
  const phone = libyanPhone(str(b.phone, 40));
  if (!isPlan(b.plan) || !name) return reply({ error: 'اكتب اسمك واختر المدة.' }, 400);
  if (!phone) return reply({ error: 'اكتب رقم هاتف ليبي صحيحاً، مثل 0912345678.' }, 400);
  const v = visitor(request);
  const now = Date.now();
  const plan = b.plan;
  const amount = PLANS[plan].lyd;
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  try {
    if ((await caps(env.DB)).ai_sales !== 1) return reply({ error: 'الاشتراك غير متاح بعد.' }, 403);
    const cfg = await config(env);
    const method = cfg.ready && cfg.webhookSecret ? 'mypay' : 'manual';
    const ip = await ipHash(request, now);
    // المشترك الحالي أو المنتهي على هذا الجهاز يجدّد اشتراكه نفسه
    const r = await env.DB
      .prepare(`INSERT INTO ai_orders (id, ts, uid, ip, plan, amount, name, phone, method, sub_id)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT s.id FROM ai_devices d JOIN ai_subs s ON s.id = d.sub_id WHERE d.uid = ? AND s.status = 'active')
        WHERE (SELECT COUNT(*) FROM ai_orders WHERE uid = ? AND ts > ?) < ? AND (SELECT COUNT(*) FROM ai_orders WHERE ip = ? AND ts > ?) < ?`)
      .bind(id, now, v.uid, ip, plan, amount, name, phone, method, v.uid, v.uid, now - DAY, UID_ORDERS, ip, now - DAY, IP_ORDERS)
      .run();
    if (!r.meta.changes) return reply({ error: 'طلبات كثيرة اليوم. حاول غداً.' }, 429, v.headers);
    if (method === 'mypay') {
      const at = `${new URL(request.url).origin}/api/ai/pay`;
      try {
        const p = await createPayment(cfg, { amount, custom: `ai-${id}`, fullName: name, phone, email: '', gateway: '',
          returnUrl: `${at}/return?order=${id}`, cancelUrl: `${at}/return?order=${id}&cancel=1`, webhookUrl: `${at}/webhook` });
        await env.DB.prepare('UPDATE ai_orders SET token = ? WHERE id = ?').bind(p.token, id).run();
        return reply({ order: id, url: p.url }, 200, v.headers);
      } catch (e) {
        console.error('ai/pay create', e);
        await env.DB.prepare("UPDATE ai_orders SET method = 'manual', note = ? WHERE id = ?").bind(String(e).slice(0, 300), id).run();
      }
    }
    return reply({ order: id }, 200, v.headers);
  } catch (e) {
    console.error('ai/pay', e);
    return reply({ error: DOWN }, 503);
  }
}

/** رقم الطلب العشوائي يكفي لعرض الرمز، لأن محافظ الدفع قد تعيد المشترك إلى متصفح آخر. */
export async function payState({ request, env }: Ctx): Promise<Response> {
  const id = new URL(request.url).searchParams.get('order') ?? '';
  try {
    const o = await env.DB
      .prepare('SELECT o.status, o.method, o.plan, o.amount, s.code, s.ends FROM ai_orders o LEFT JOIN ai_subs s ON s.id = o.sub_id WHERE o.id = ?')
      .bind(id)
      .first<{ status: string; method: string; plan: string; amount: number; code: string | null; ends: number | null }>();
    if (!o) return reply({ error: 'لم نجد هذا الطلب.' }, 404);
    if (o.status === 'paid') return reply({ status: 'paid', plan: o.plan, amount: o.amount, code: o.code, ends: o.ends });
    const wa = await env.DB.prepare("SELECT value FROM settings WHERE key = 'whatsapp_academy'").bind().first<{ value: string }>();
    return reply({ status: o.status, method: o.method, plan: o.plan, amount: o.amount, whatsapp: (wa?.value ?? '').replace(/\D/g, '') });
  } catch (e) {
    console.error('ai/pay state', e);
    return reply({ error: DOWN }, 503);
  }
}

export function payBack({ request }: Ctx): Response {
  const u = new URL(request.url);
  const id = (u.searchParams.get('order') ?? '').replace(/[^a-f0-9]/g, '').slice(0, 32);
  return new Response(null, { status: 303, headers: { location: `${u.origin}/ai/subscribe?order=${id}${u.searchParams.has('cancel') ? '&cancel=1' : ''}` } });
}

export async function payHook({ request, env }: Ctx): Promise<Response> {
  const raw = await request.text();
  let b: Record<string, unknown> = {};
  try {
    b = (JSON.parse(raw) as Record<string, unknown> | null) ?? {};
  } catch {
    // يُسجَّل كتوقيع خاطئ
  }
  const cfg = await config(env);
  const ok = await signatureOk(cfg.webhookSecret, raw, request.headers.get('x-mypay-signature'));
  const s = (k: string, n: number) => String(b[k] ?? '').slice(0, n);
  const end = async (outcome: string, status = 200) => {
    await env.DB.prepare('INSERT INTO mypay_events (ts, custom, token, status, event, sig_ok, outcome, amount) VALUES (?,?,?,?,?,?,?,?)')
      .bind(Date.now(), s('custom', 40), s('token', 80), s('status', 30), s('event', 40), ok ? 1 : 0, outcome, s('amount', 20)).run();
    return reply({ outcome }, status);
  };
  if (!ok) return end('bad_signature', 401);
  const o = await env.DB.prepare('SELECT * FROM ai_orders WHERE id = ? OR (token IS NOT NULL AND token = ?)').bind(s('custom', 40).replace(/^ai-/, ''), s('token', 80)).first<Order>();
  if (!o) return end('no_match', 202);
  const v = verdict(b);
  if (v === 'paid') return end((await confirmPaid(env.DB, o.id, 'mypay')) ? 'paid' : 'already_paid');
  if (v === 'failed') {
    await env.DB.prepare("UPDATE ai_orders SET status = 'failed' WHERE id = ? AND status = 'pending'").bind(o.id).run();
    return end('failed');
  }
  return end('unknown_status', 202);
}
