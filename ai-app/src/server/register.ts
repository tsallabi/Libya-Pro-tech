import { libyanPhone } from '../../../functions/_mypay.js';
import { COUNTRIES, type Profile } from '../lib/places';
import { DOWN, ipHash } from './chat';
import { reply, sameSite, visitor, type Ctx, type Db } from './db';
import { body, str } from './subs';

/** شبكات الهاتف تجمع مستخدمين كثيرين خلف عنوان واحد، لذلك الحد واسع. */
export const IP_REGS = 100;

/** 09xxxxxxxx لليبيا، و+ مع مفتاح الدولة لغيرها. null: رقم غير صحيح. */
export function phoneOf(raw: string, country: string): string | null {
  const t = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  const ly = libyanPhone(t) as string | null;
  if (ly || country === 'LY') return ly;
  const d = t.replace(/\D+/g, '').replace(/^00/, '');
  return /^(\+|00)/.test(t.trim()) && /^[1-9]\d{7,14}$/.test(d) ? `+${d}` : null;
}

const find = (db: Db, uid: string) => db.prepare('SELECT name, phone, country, city FROM ai_users WHERE uid = ?').bind(uid).first<Profile>();

/** بيانات هذا الجهاز فقط. لا نعيد أبداً بيانات رقم سُجّل من جهاز آخر. */
export async function profile({ request, env }: Ctx): Promise<Response> {
  const v = visitor(request);
  try {
    return reply({ profile: await find(env.DB, v.uid) }, 200, v.headers);
  } catch (e) {
    console.error('ai/register', e);
    return reply({ error: DOWN }, 503);
  }
}

/** تسجيل أو تعديل، أو حذف بـ { off: true }. */
export async function register({ request, env }: Ctx): Promise<Response> {
  if (!sameSite(request)) return reply({ error: 'افتح الصفحة من الموقع.' }, 403);
  const b = await body(request);
  const v = visitor(request);
  const now = Date.now();
  try {
    if (b.off === true) {
      await env.DB.prepare('DELETE FROM ai_users WHERE uid = ?').bind(v.uid).run();
      return reply({ profile: null }, 200, v.headers);
    }
    const name = str(b.name, 80).replace(/\s+/g, ' ');
    const country = str(b.country, 2);
    const city = str(b.city, 60).replace(/\s+/g, ' ');
    if (!/\p{L}.*\p{L}/u.test(name)) return reply({ error: 'اكتب اسمك.' }, 400);
    if (!Object.hasOwn(COUNTRIES, country)) return reply({ error: 'اختر الدولة.' }, 400);
    if (!/\p{L}.*\p{L}/u.test(city)) return reply({ error: country === 'LY' ? 'اختر مدينتك.' : 'اكتب مدينتك.' }, 400);
    const phone = phoneOf(str(b.phone, 30), country);
    if (!phone) return reply({ error: country === 'LY' ? 'اكتب رقم هاتف ليبي صحيحاً، مثل 0912345678.' : 'اكتب رقم الهاتف مع مفتاح الدولة، مثل ‎+21612345678.' }, 400);
    const ip = await ipHash(request, now);
    const r = await env.DB
      .prepare(`INSERT INTO ai_users (uid, ts, upd, name, phone, country, city, ip) SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM ai_users WHERE uid = ?) OR (SELECT COUNT(*) FROM ai_users WHERE ip = ?) < ?
        ON CONFLICT(uid) DO UPDATE SET upd = excluded.upd, name = excluded.name, phone = excluded.phone, country = excluded.country, city = excluded.city`)
      .bind(v.uid, now, now, name, phone, country, city, ip, v.uid, ip, IP_REGS)
      .run();
    if (!r.meta.changes) return reply({ error: 'تسجيلات كثيرة وصلت من شبكتك اليوم. حاول غداً أو من شبكة أخرى.' }, 429, v.headers);
    return reply({ profile: { name, phone, country, city } satisfies Profile }, 200, v.headers);
  } catch (e) {
    console.error('ai/register', e);
    return reply({ error: DOWN }, 503);
  }
}

/** شخص واحد قد يسجّل من أكثر من جهاز: نعدّه مرة واحدة برقم هاتفه، ونعرض أحدث بياناته. */
export async function people(db: Db): Promise<Record<string, string | number | null>[]> {
  const { results } = await db
    .prepare(`SELECT u.phone, u.name, u.country, u.city, MAX(u.upd) upd, COUNT(*) devices,
      (SELECT MIN(f.ts) FROM ai_users f WHERE f.phone = u.phone) ts,
      EXISTS (SELECT 1 FROM ai_users x JOIN ai_devices d ON d.uid = x.uid JOIN ai_subs s ON s.id = d.sub_id WHERE x.phone = u.phone AND s.status = 'active' AND s.ends > ?) sub
      FROM ai_users u GROUP BY u.phone ORDER BY ts DESC LIMIT 5000`)
    .bind(Date.now())
    .all<Record<string, string | number | null>>();
  return results.map((r) => ({ ...r, country: COUNTRIES[String(r.country)] ?? r.country }));
}
