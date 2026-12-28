/**
 * حدود الرسائل وسقف التكلفة.
 * كل رسالة تحجز أقصى تكلفة ممكنة قبل إرسالها، بأمر SQL واحد يفحص كل الحدود معاً،
 * ثم تُسوّى بالتكلفة الفعلية. لذلك لا تتجاوز السقف طلبات وصلت في اللحظة نفسها.
 */
import { FREE, SUB, type Quota, type Tier } from '../lib/plans';
import type { Bind, Db } from './db';

const DAY = 86_400_000;
const TRIPOLI = 2 * 3_600_000; // ليبيا UTC+2 طوال السنة
/** شبكات الهاتف في ليبيا تجمع مستخدمين كثيرين خلف عنوان واحد، لذلك الحد واسع. */
export const IP_PER_DAY = 300;

export const dayKey = (ts: number): string => new Date(ts + TRIPOLI).toISOString().slice(0, 10);
export const dayStart = (ts: number): number => Math.floor((ts + TRIPOLI) / DAY) * DAY - TRIPOLI;

/** أول يوم في دورة الرصيد الحالية. الرصيد يتجدد يوم تجديد الاشتراك في Claude، لا أول الشهر. */
export function cycleStart(ts: number, renews: number): string {
  const d = new Date(ts + TRIPOLI);
  const at = (y: number, m: number) => new Date(Date.UTC(y, m, Math.min(renews, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
  const now = at(d.getUTCFullYear(), d.getUTCMonth());
  return (now.getTime() <= d.getTime() ? now : at(d.getUTCFullYear(), d.getUTCMonth() - 1)).toISOString().slice(0, 10);
}

/** بالدولار، ويوم التجديد. تُعدّل من لوحة الإدارة. */
export const CAPS = { ai_cap_free: 120, ai_cap_free_day: 8, ai_cap_subs: 60, ai_cycle_day: 1, ai_sales: 0 };
export type Caps = typeof CAPS;
export async function caps(db: Db): Promise<Caps> {
  const { results } = await db.prepare("SELECT key, value FROM settings WHERE key LIKE 'ai_%'").all<{ key: string; value: string }>();
  const out = { ...CAPS };
  for (const { key, value } of results) if (key in CAPS && Number.isFinite(Number(value))) out[key as keyof Caps] = Number(value);
  return out;
}

export type Sub = { id: number; starts: number; ends: number };
export type Who = { uid: string; ip: string; sub: Sub | null };

export async function whoIs(db: Db, uid: string, ip: string, now: number): Promise<Who> {
  const sub = await db
    .prepare("SELECT s.id, s.starts, s.ends FROM ai_devices d JOIN ai_subs s ON s.id = d.sub_id WHERE d.uid = ? AND s.status = 'active' AND s.ends > ?")
    .bind(uid, now)
    .first<Sub>();
  return { uid, ip, sub };
}

export type Reason = 'day' | 'month' | 'adv' | 'plan' | 'cost' | 'ip' | 'pool' | 'poolday';
export const WHY: Record<Reason, string> = {
  day: 'وصلت إلى حد رسائل اليوم. يتجدد بعد منتصف الليل، والدروس مفتوحة لك.',
  month: 'استعملت كل رسائل هذا الشهر من اشتراكك.',
  adv: 'استعملت كل الرسائل المتقدمة لهذا الشهر. أكمل بالرسائل العادية.',
  plan: 'الرسائل المتقدمة للمشتركين.',
  cost: 'وصل اشتراكك إلى حد الاستخدام لهذا الشهر.',
  ip: 'رسائل كثيرة وصلت من شبكتك اليوم. حاول غداً أو من شبكة أخرى.',
  pool: 'انتهت الحصة المجانية لهذا الشهر. الدروس مفتوحة لك.',
  poolday: 'انتهت الحصة المجانية لليوم. حاول غداً، والدروس مفتوحة لك.',
};
const SUBS_POOL = 'الخدمة متوقفة مؤقتاً للمشتركين، ونعمل على إعادتها.';
export const why = (r: Reason, w: Who): string => (r === 'pool' && w.sub ? SUBS_POOL : WHY[r]);

type Rule = { why: Reason; used: string; binds: Bind[]; add: number; max: number };
const COUNT = "(SELECT COUNT(*) FROM ai_msgs WHERE who = ? AND ts >= ? AND status != 'failed'";
const SPENT = '(SELECT COALESCE(SUM(micro), 0) FROM ai_spend WHERE pool = ? AND day >= ?)';
const whoKey = (w: Who) => (w.sub ? `s:${w.sub.id}` : `u:${w.uid}`);
const usd = (n: number) => Math.round(n * 1e6);

function rules(w: Who, tier: Tier, micro: number, c: Caps, now: number): Rule[] {
  const me = whoKey(w);
  const today = dayStart(now);
  const cycle = cycleStart(now, c.ai_cycle_day);
  const pool: Rule = { why: 'pool', used: SPENT, binds: [w.sub ? 'subs' : 'free', cycle], add: micro, max: usd(w.sub ? c.ai_cap_subs : c.ai_cap_free) };
  if (!w.sub)
    return [
      { why: 'day', used: `${COUNT})`, binds: [me, today], add: 1, max: FREE.perDay },
      pool,
      { why: 'poolday', used: SPENT, binds: ['free', dayKey(now)], add: micro, max: usd(c.ai_cap_free_day) },
      { why: 'ip', used: '(SELECT COUNT(*) FROM ai_msgs WHERE ip = ? AND day = ?)', binds: [w.ip, dayKey(now)], add: 1, max: IP_PER_DAY },
    ];
  // شهر المشترك 30 يوماً من بداية اشتراكه
  const month = w.sub.starts + Math.floor((now - w.sub.starts) / (30 * DAY)) * 30 * DAY;
  return [
    ...(tier === 'adv'
      ? [{ why: 'adv' as const, used: `${COUNT} AND tier = 'adv')`, binds: [me, month], add: 1, max: SUB.advPerMonth }]
      : [
          { why: 'day' as const, used: `${COUNT} AND tier = 'basic')`, binds: [me, today], add: 1, max: SUB.perDay },
          { why: 'month' as const, used: `${COUNT} AND tier = 'basic')`, binds: [me, month], add: 1, max: SUB.perMonth },
        ]),
    { why: 'cost', used: '(SELECT COALESCE(SUM(micro), 0) FROM ai_msgs WHERE who = ? AND ts >= ?)', binds: [me, month], add: micro, max: SUB.maxMicro },
    pool,
  ];
}

async function readings(db: Db, list: Rule[]): Promise<number[]> {
  const row = await db
    .prepare(`SELECT ${list.map((r, i) => `${r.used} AS r${i}`).join(', ')}`)
    .bind(...list.flatMap((r) => r.binds))
    .first<Record<string, number>>();
  return list.map((_, i) => row?.[`r${i}`] ?? 0);
}

export type Hold = { id: number } | { refused: Reason };

export async function hold(db: Db, w: Who, tier: Tier, micro: number, now: number): Promise<Hold> {
  if (tier === 'adv' && !w.sub) return { refused: 'plan' };
  const list = rules(w, tier, micro, await caps(db), now);
  const r = await db
    .prepare(`INSERT INTO ai_msgs (ts, day, who, ip, pool, tier, micro) SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${list.map((x) => `${x.used} + ? <= ?`).join(' AND ')}`)
    .bind(now, dayKey(now), whoKey(w), w.ip, w.sub ? 'subs' : 'free', tier, micro, ...list.flatMap((x) => [...x.binds, x.add, x.max]))
    .run();
  if (r.meta.changes > 0) return { id: r.meta.last_row_id };
  const now_ = await readings(db, list);
  return { refused: (list.find((x, i) => (now_[i] ?? 0) + x.add > x.max) ?? list[0]!).why };
}

/** micro = null: التكلفة الفعلية غير معروفة (انقطع الرد)، فيبقى الحجز كما هو احتياطاً. */
export async function settle(db: Db, id: number, status: 'ok' | 'failed', micro: number | null): Promise<void> {
  await db.prepare('UPDATE ai_msgs SET status = ?, micro = COALESCE(?, micro) WHERE id = ?').bind(status, micro, id).run();
}

export async function quota(db: Db, w: Who, live: boolean, now: number): Promise<Quota> {
  const c = await caps(db);
  const basic = rules(w, 'basic', 0, c, now);
  const list = w.sub ? [...basic, rules(w, 'adv', 0, c, now)[0]!] : basic;
  const used = await readings(db, list);
  const left = (r: Reason) => {
    const i = list.findIndex((x) => x.why === r);
    return i < 0 ? Infinity : Math.max(0, list[i]!.max - (used[i] ?? 0));
  };
  const shut = (['pool', 'poolday', 'cost', 'ip'] as const).find((r) => left(r) <= 0);
  return {
    plan: w.sub ? 'sub' : 'free',
    left: Math.min(left('day'), left('month')),
    of: w.sub ? SUB.perDay : FREE.perDay,
    advLeft: w.sub ? left('adv') : 0,
    ends: w.sub?.ends ?? null,
    closed: shut ? why(shut, w) : left('month') <= 0 ? WHY.month : null,
    live,
    sales: c.ai_sales === 1,
  };
}
