import { DOWN } from './chat';
import { reply, sameSite, visitor, type Ctx, type Stmt } from './db';
import { whoIs } from './limits';
import { body } from './subs';

/** يطابقها العميل في src/lib/sync.ts */
export const PUSH = 10;
export const MAX_DATA = 200_000;
const MAX_LIVE = 200;
const KEEP = 90 * 86_400_000;

type Item = { id: string; at: number; data: string | null };
const item = (v: unknown): v is Item => {
  const x = v as Partial<Item> | null;
  return typeof x === 'object' && x !== null && typeof x.id === 'string' && /^[a-z0-9]{1,20}$/.test(x.id) && Number.isSafeInteger(x.at)
    && (x.data === null || (typeof x.data === 'string' && x.data.length <= MAX_DATA));
};

/**
 * { sub, rev, push } ← تغييرات الجهاز. → { sub, rev, items } كل ما تغيّر على الخادم بعد rev.
 * الأحدث (at) يغلب. { wipe: true } يحذف كل النسخ من الخادم.
 */
export async function sync({ request, env, waitUntil }: Ctx): Promise<Response> {
  if (!sameSite(request)) return reply({ error: 'افتح الصفحة من الموقع.' }, 403);
  const b = await body(request);
  const push: unknown[] = Array.isArray(b.push) ? b.push : [];
  if (push.length > PUSH || !push.every(item)) return reply({ error: 'تعذّر حفظ المحادثات.' }, 400);
  const now = Date.now();
  const db = env.DB;
  try {
    const { sub } = await whoIs(db, visitor(request).uid, '', now);
    if (!sub) return reply({ error: 'حفظ المحادثات للمشتركين.' }, 403);
    // الجهاز انتقل إلى اشتراك آخر: لا نخلط محادثات اشتراكين
    if (b.sub != null && b.sub !== sub.id) return reply({ error: 'تغيّر الاشتراك على هذا الجهاز.' }, 409);
    if (b.wipe === true) {
      await db.prepare('DELETE FROM ai_convs WHERE sub_id = ?').bind(sub.id).run();
      return reply({ sub: sub.id, rev: 0, items: [] });
    }
    const list: Stmt[] = push.map((x) =>
      db.prepare(`INSERT INTO ai_convs (sub_id, id, at, rev, data)
        SELECT ?1, ?2, ?3, MAX(?5, (SELECT COALESCE(MAX(rev), 0) + 1 FROM ai_convs WHERE sub_id = ?1)), ?4
        WHERE ?4 IS NULL OR EXISTS (SELECT 1 FROM ai_convs WHERE sub_id = ?1 AND id = ?2) OR (SELECT COUNT(*) FROM ai_convs WHERE sub_id = ?1 AND data IS NOT NULL) < ?6
        ON CONFLICT(sub_id, id) DO UPDATE SET at = excluded.at, rev = excluded.rev, data = excluded.data WHERE excluded.at > at`)
        .bind(sub.id, x.id, x.at, x.data, now, MAX_LIVE));
    if (list.length) await db.batch(list);
    const { results } = await db.prepare('SELECT id, at, rev, data FROM ai_convs WHERE sub_id = ? AND rev > ? ORDER BY rev LIMIT 40')
      .bind(sub.id, Number.isSafeInteger(b.rev) ? (b.rev as number) : 0).all<Item & { rev: number }>();
    waitUntil(db.prepare('DELETE FROM ai_convs WHERE sub_id IN (SELECT id FROM ai_subs WHERE ends < ?)').bind(now - KEEP).run().catch((e: unknown) => console.error('ai/sync clean', e)));
    return reply({ sub: sub.id, rev: results.at(-1)?.rev ?? b.rev ?? 0, items: results.map(({ id, at, data }) => ({ id, at, data })), more: results.length === 40 });
  } catch (e) {
    console.error('ai/sync', e);
    return reply({ error: DOWN }, 503);
  }
}
