import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Quota } from '../lib/plans';
import { cost, trim } from './claude';
import type { Bind, Db, Env, Stmt } from './db';
import { createHmac } from 'node:crypto';
import { activate, adminGet, adminPost, chat, me, payBack, payHook, payNew, payState, profile, register, sync } from './index';
import { cycleStart, dayKey, dayStart, hold, type Who } from './limits';

/** قاعدة SQLite حقيقية بواجهة D1، ومعها ملف الجداول نفسه الذي يُنشر. */
function d1(): Db & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../../../db/schema.sql', import.meta.url), 'utf8'));
  raw.exec(readFileSync(new URL('../../../db/ai.sql', import.meta.url), 'utf8'));
  const stmt = (sql: string, v: Bind[] = []): Stmt => ({
    bind: (...x) => stmt(sql, x),
    first: async <T>() => (raw.prepare(sql).get(...v) as T | undefined) ?? null,
    all: async <T>() => ({ results: raw.prepare(sql).all(...v) as T[] }),
    run: async () => {
      const r = raw.prepare(sql).run(...v);
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
  });
  return {
    raw,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      raw.exec('BEGIN');
      try { for (const x of list) await x.run(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}

let db: ReturnType<typeof d1>;
let env: Env;
let jobs: Promise<unknown>[];
const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const C = 'c'.repeat(32);
const ctx = (path: string, uid: string | null, body?: unknown, ip = '1.1.1.1', extra: Record<string, string> = {}) => ({
  request: new Request(`http://x/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'cf-connecting-ip': ip, ...(uid ? { cookie: `lp_ai=${uid}` } : {}), ...extra },
  }),
  env,
  waitUntil: (p: Promise<unknown>) => void jobs.push(p),
});
const say = (text = 'سلام', more: object = {}) => ({ messages: [{ role: 'user', content: text }], ...more });
const ask = async (uid: string | null, more: object = {}, ip?: string) => {
  const r = await chat(ctx('ai/chat', uid, say('سلام', more), ip));
  const text = await r.text().catch(() => 'cut');
  await Promise.all(jobs);
  return { status: r.status, text };
};
const q = async (uid: string): Promise<Quota> => (await me(ctx('ai/me', uid))).json() as Promise<Quota>;
const fill = (who: string, n: number, more: { tier?: string; ts?: number; micro?: number; pool?: string } = {}) => {
  const ts = more.ts ?? Date.now();
  for (let i = 0; i < n; i++)
    db.raw.prepare("INSERT INTO ai_msgs (ts, day, who, ip, pool, tier, status, micro) VALUES (?,?,?,'z',?,?,'ok',?)").run(ts, dayKey(ts), who, more.pool ?? (who[0] === 's' ? 'subs' : 'free'), more.tier ?? 'basic', more.micro ?? 0);
};
const spent = (pool: string) => db.raw.prepare('SELECT COALESCE(SUM(micro),0) m, COALESCE(SUM(n),0) n FROM ai_spend WHERE pool = ?').get(pool) as { m: number; n: number };
const newSub = async () => ((await (await adminPost(ctx('admin/ai', null, { action: 'create', plan: 'm1', name: 'سالم' }))).json()) as { code: string }).code;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db = d1();
  env = { DB: db };
  jobs = [];
});

describe('التوقيت', () => {
  it('اليوم يبدأ بمنتصف الليل في ليبيا', () => {
    expect(dayKey(Date.parse('2026-12-28T21:59:00Z'))).toBe('2026-12-28');
    expect(dayKey(Date.parse('2026-12-28T22:00:00Z'))).toBe('2026-12-29');
    expect(new Date(dayStart(Date.parse('2026-12-28T23:00:00Z'))).toISOString()).toBe('2026-12-28T22:00:00.000Z');
  });
  it('دورة الرصيد تتبع يوم التجديد حتى في الأشهر القصيرة', () => {
    const at = (d: string, n: number) => cycleStart(Date.parse(`${d}T12:00:00Z`), n);
    expect(at('2026-12-28', 1)).toBe('2026-12-01');
    expect(at('2027-01-10', 15)).toBe('2026-12-15');
    expect(at('2027-02-28', 31)).toBe('2027-02-28');
    expect(at('2027-03-30', 31)).toBe('2027-02-28');
  });
});

describe('المجاني', () => {
  it('10 رسائل ثم رفض واضح، ومستخدم آخر لا يتأثر', async () => {
    for (let i = 0; i < 10; i++) expect((await ask(A)).status).toBe(200);
    const r = await ask(A);
    expect(r.status).toBe(429);
    expect(r.text).toContain('حد رسائل اليوم');
    expect((await q(A)).left).toBe(0);
    expect((await q(B)).left).toBe(10);
  }, 60_000);
  it('رسائل الأمس لا تُحسب', async () => {
    fill(`u:${A}`, 10, { ts: dayStart(Date.now()) - 1000 });
    expect((await q(A)).left).toBe(10);
  });
  it('30 طلباً في اللحظة نفسها لا تتجاوز 10', async () => {
    const w: Who = { uid: A, ip: 'i', sub: null };
    const r = await Promise.all(Array.from({ length: 30 }, () => hold(db, w, 'basic', 5, Date.now())));
    expect(r.filter((x) => 'id' in x)).toHaveLength(10);
  });
  it('حذف الكوكي لا يفتح رسائل بلا نهاية من الشبكة نفسها', async () => {
    const w = (n: number): Who => ({ uid: String(n), ip: 'same', sub: null });
    for (let i = 0; i < 300; i++) expect(await hold(db, w(i), 'basic', 0, Date.now())).toHaveProperty('id');
    expect(await hold(db, w(999), 'basic', 0, Date.now())).toEqual({ refused: 'ip' });
  });
  it('السقف الشهري واليومي بالدولار', async () => {
    const w: Who = { uid: A, ip: 'i', sub: null };
    fill('u:x', 1, { micro: 7_999_990 });
    expect(await hold(db, w, 'basic', 11, Date.now())).toEqual({ refused: 'poolday' });
    expect(await hold(db, w, 'basic', 10, Date.now())).toHaveProperty('id');
    db.raw.exec("INSERT INTO settings VALUES ('ai_cap_free','5')");
    expect(await hold(db, w, 'basic', 0, Date.now())).toEqual({ refused: 'pool' });
    expect((await q(A)).closed).toContain('الحصة المجانية');
  });
  it('الرسائل المتقدمة للمشتركين فقط', async () => expect((await ask(A, { tier: 'adv' })).text).toContain('للمشتركين'));
});

describe('المشترك', () => {
  it('الرمز يفتح 100 رسالة و30 متقدمة، على جهازين فقط', async () => {
    const code = await newSub();
    expect(code).toMatch(/^AI-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const on = async (uid: string, c = code) => activate(ctx('ai/activate', uid, { code: c }));
    expect(await (await on(A, ` ${code.toLowerCase().replaceAll('-', ' ')} `)).json()).toMatchObject({ plan: 'sub', left: 100, advLeft: 30 });
    expect((await on(A)).status).toBe(200);
    expect((await on(B)).status).toBe(200);
    expect((await on(C)).status).toBe(409);
    await activate(ctx('ai/activate', B, { off: true }));
    expect((await on(C)).status).toBe(200);
    expect((await q(B)).plan).toBe('free');
    expect((await on(B, 'AI-0000')).status).toBe(404);
  });
  it('الحصة مشتركة بين الجهازين، وحدود اليوم والشهر والتكلفة', async () => {
    const code = await newSub();
    for (const u of [A, B]) await activate(ctx('ai/activate', u, { code }));
    fill('s:1', 99);
    expect((await ask(A)).status).toBe(200);
    expect((await ask(B)).status).toBe(429);
    expect((await ask(B, { tier: 'adv' })).status).toBe(200);
    fill('s:1', 29, { tier: 'adv' });
    expect((await ask(B, { tier: 'adv' })).text).toContain('المتقدمة');
    fill('s:1', 1, { micro: 3_000_000, tier: 'adv' });
    expect((await q(A)).closed).toContain('حد الاستخدام');
  });
  it('1500 في الشهر ثم تتجدد بعد 30 يوماً من بداية الاشتراك', async () => {
    const start = Date.now() - 29 * 86_400_000;
    const w: Who = { uid: A, ip: 'i', sub: { id: 9, starts: start, ends: start + 90 * 86_400_000 } };
    fill('s:9', 1500, { ts: start + 1000 });
    expect(await hold(db, w, 'basic', 0, Date.now())).toEqual({ refused: 'month' });
    expect(await hold(db, w, 'basic', 0, Date.now() + 2 * 86_400_000)).toHaveProperty('id');
  });
  it('امتلاء حصة المجانيين لا يوقف المشترك', async () => {
    await activate(ctx('ai/activate', A, { code: await newSub() }));
    fill('u:x', 1, { micro: 120_000_000 });
    expect((await ask(B)).status).toBe(429);
    expect((await ask(A)).status).toBe(200);
  });
  it('الإيقاف والانتهاء يعيدان المستخدم إلى المجاني', async () => {
    await activate(ctx('ai/activate', A, { code: await newSub() }));
    await adminPost(ctx('admin/ai', null, { action: 'cancel', id: 1 }));
    expect((await q(A)).plan).toBe('free');
    await adminPost(ctx('admin/ai', null, { action: 'resume', id: 1 }));
    expect((await q(A)).plan).toBe('sub');
    db.raw.exec('UPDATE ai_subs SET ends = 1');
    expect((await q(A)).plan).toBe('free');
  });
  it('السقف لا يقبل قيمة فارغة أو سالبة', async () => {
    const v = { action: 'caps', ai_cap_free: 1, ai_cap_free_day: 1, ai_cap_subs: 1, ai_cycle_day: 5, ai_sales: 0 };
    for (const x of [{ ai_cap_free: '' }, { ai_cap_subs: -1 }, { ai_cycle_day: 32 }, { ai_sales: 2 }]) expect((await adminPost(ctx('admin/ai', null, { ...v, ...x }))).status).toBe(400);
    expect((await adminPost(ctx('admin/ai', null, v))).status).toBe(200);
  });
});

describe('حفظ المحادثات', () => {
  /** جهاز كامل: تخزين ومتجر ومزامنة، متصل بالخادم الحقيقي. */
  const device = async (uid: string) => {
    const mem = new Map<string, string>();
    const use = () => {
      vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
      vi.stubGlobal('fetch', (_: string, i: { body: string }) => sync(ctx('ai/sync', uid, i.body)));
    };
    use();
    vi.resetModules();
    const [store, sy] = [await import('../lib/store'), await import('../lib/sync')];
    return {
      store,
      start: () => { use(); return sy.startSync(); },
      sync: () => { use(); return sy.syncNow(); },
      wipe: () => { use(); return sy.wipeSync(); },
      add: (text: string) => { use(); return store.createConv({ mode: 'free', lesson: null, text }); },
      titles: () => store.getState().convs.map((c) => c.title).sort(),
    };
  };
  const rows = () => db.raw.prepare('SELECT * FROM ai_convs').all() as { data: string | null }[];
  let one: Awaited<ReturnType<typeof device>>;
  let two: typeof one;
  let code: string;
  beforeEach(async () => {
    code = await newSub();
    for (const u of [A, B]) await activate(ctx('ai/activate', u, { code }));
    one = await device(A);
    two = await device(B);
    return () => vi.unstubAllGlobals();
  });

  it('محادثات الجهازين تجتمع، والرد والحذف ينتقلان', async () => {
    const id = one.add('من الأول');
    two.add('من الثاني');
    expect(await one.start()).toBeNull();
    expect(await two.start()).toBeNull();
    await one.sync();
    expect(one.titles()).toEqual(['من الأول', 'من الثاني']);
    expect(two.titles()).toEqual(one.titles());
    two.store.append(id, { role: 'assistant', text: 'رد' });
    await two.sync();
    await one.sync();
    expect(one.store.getState().convs.find((c) => c.id === id)?.msgs).toHaveLength(2);
    one.store.removeConv(id);
    await one.sync();
    await two.sync();
    expect(two.titles()).toEqual(['من الثاني']);
    expect(rows().filter((r) => r.data?.includes('من الأول'))).toHaveLength(0);
  });
  it('75 محادثة تنتقل كلها على دفعات', async () => {
    for (let i = 0; i < 75; i++) one.add(`م${i}`);
    await one.start();
    await two.start();
    expect(two.titles()).toHaveLength(75);
  });
  it('رسالة تُكتب أثناء الإرسال لا تضيع', async () => {
    const id = one.add('س');
    await one.start();
    one.store.append(id, { role: 'user', text: '2' });
    const p = one.sync();
    one.store.append(id, { role: 'user', text: '3' });
    await p;
    await one.sync();
    await two.start();
    expect(two.store.getState().convs[0]?.msgs).toHaveLength(3);
  });
  it('لا شيء يُحفظ دون تفعيل، والمجاني يُرفض', async () => {
    one.add('خاص');
    await one.sync();
    expect(rows()).toHaveLength(0);
    const free = await device(C);
    expect(await free.start()).toContain('للمشتركين');
  });
  it('الحذف من الخادم يُبقي نسخ الجهاز، والحفظ من جديد يصل إلى الآخر', async () => {
    one.add('أ');
    await one.start();
    await two.start();
    await one.wipe();
    expect(rows()).toHaveLength(0);
    expect(one.titles()).toEqual(['أ']);
    one.add('ب');
    await one.start();
    await two.sync();
    expect(two.titles()).toEqual(['أ', 'ب']);
  });
  it('الانتقال إلى اشتراك آخر لا يخلط المحادثات', async () => {
    one.add('أ');
    await one.start();
    await activate(ctx('ai/activate', A, { code: await newSub() }));
    one.add('ب');
    expect(await one.sync()).toContain('تغيّر الاشتراك');
    expect(rows()).toHaveLength(1);
  });
  it('مدخلات خاطئة وتنظيف المنتهي', async () => {
    for (const push of [[{ id: '../x', at: 1, data: null }], [{ id: 'a', at: 'x', data: null }], [{ id: 'a', at: 1, data: 'x'.repeat(200_001) }], Array(11).fill({ id: 'a', at: 1, data: null })])
      expect((await sync(ctx('ai/sync', A, { push }))).status).toBe(400);
    db.raw.exec("INSERT INTO ai_subs (id, ts, code, plan, starts, ends) VALUES (77, 1, 'old', 'm1', 1, 2); INSERT INTO ai_convs VALUES (77, 'z', 1, 1, '{}')");
    await sync(ctx('ai/sync', A, {}));
    await Promise.all(jobs);
    expect(rows()).toHaveLength(0);
  });
});

describe('الدفع', () => {
  const form = { plan: 'm1', name: 'سالم', phone: '0912345678' };
  let gate: 'ok' | 'down';
  let sent: Record<string, string>;
  beforeEach(() => {
    gate = 'ok';
    db.raw.exec("INSERT INTO settings VALUES ('ai_sales','1'),('mypay_client_id','a'),('mypay_client_secret','b'),('mypay_webhook_secret','sec'),('whatsapp_academy','+218 91')");
    vi.stubGlobal('fetch', async (u: string, i: { body: string }) => {
      if (gate === 'down') return new Response('x', { status: 500 });
      if (u.endsWith('/token')) return Response.json({ data: { access_token: 't' } });
      sent = JSON.parse(i.body) as Record<string, string>;
      return Response.json({ data: { payment_url: 'https://pay/x', token: 'tok' } });
    });
    return () => vi.unstubAllGlobals();
  });
  const buy = async (uid = A, more: object = {}) => (await (await payNew(ctx('ai/pay', uid, { ...form, ...more }))).json()) as { order: string; url?: string; error?: string };
  const hook = async (order: string, event = 'payment.success', secret = 'sec') => {
    const raw = JSON.stringify({ custom: `ai-${order}`, event, amount: '50.00' });
    return (await payHook(ctx('ai/pay/webhook', null, raw, '1', { 'x-mypay-signature': createHmac('sha256', secret).update(raw).digest('hex') }))).status;
  };
  const state = async (order: string) => (await (await payState(ctx(`ai/pay?order=${order}`, null))).json()) as { status: string; code?: string; ends: number; method?: string; whatsapp?: string };
  const subs = () => db.raw.prepare('SELECT * FROM ai_subs').all() as { ends: number; code: string; amount: number }[];

  it('الدفع يفعّل الجهاز مرة واحدة حتى لو تكرر الإشعار', async () => {
    const o = await buy();
    expect(o.url).toBe('https://pay/x');
    expect(sent).toMatchObject({ amount: '50.00', currency: 'LYD', custom: `ai-${o.order}`, phone: '0912345678', webhook_url: 'http://x/api/ai/pay/webhook' });
    expect((await state(o.order)).status).toBe('pending');
    expect((await q(A)).plan).toBe('free');
    expect(await Promise.all([hook(o.order), hook(o.order), hook(o.order)])).toEqual([200, 200, 200]);
    expect(subs()).toHaveLength(1);
    expect((await state(o.order)).code).toBe(subs()[0]?.code);
    expect(await q(A)).toMatchObject({ plan: 'sub', left: 100 });
    expect(Math.round((subs()[0]!.ends - Date.now()) / 86_400_000)).toBe(30);
  });
  it('توقيع خاطئ أو طلب مجهول لا يفعّل شيئاً', async () => {
    const o = await buy();
    expect(await hook(o.order, 'payment.success', 'wrong')).toBe(401);
    expect(await hook('0'.repeat(32))).toBe(202);
    expect(subs()).toHaveLength(0);
  });
  it('رابط العودة وحده لا يثبت الدفع', async () => {
    const o = await buy();
    expect(payBack(ctx(`ai/pay/return?order=${o.order}`, A)).headers.get('location')).toBe(`http://x/ai/subscribe?order=${o.order}`);
    expect((await state(o.order)).status).toBe('pending');
  });
  it('التجديد يمدّد الاشتراك نفسه', async () => {
    await hook((await buy()).order);
    await hook((await buy(A, { plan: 'm3' })).order);
    expect(subs()).toHaveLength(1);
    expect(Math.round((subs()[0]!.ends - Date.now()) / 86_400_000)).toBe(120);
    expect(subs()[0]?.amount).toBe(170);
  });
  it('التجديد بعد الانتهاء يبدأ من اليوم', async () => {
    await hook((await buy()).order);
    db.raw.exec('UPDATE ai_subs SET starts = 1, ends = 2');
    await hook((await buy()).order);
    expect(Math.round((subs()[0]!.ends - Date.now()) / 86_400_000)).toBe(30);
    expect(await q(A)).toMatchObject({ plan: 'sub', left: 100 });
  });
  it('فشل ثم نجاح: النجاح يفعّل، وفشل متأخر لا يلغي المدفوع', async () => {
    const o = await buy();
    await hook(o.order, 'payment.failed');
    expect((await state(o.order)).status).toBe('failed');
    await hook(o.order);
    await hook(o.order, 'payment.failed');
    expect((await state(o.order)).status).toBe('paid');
  });
  it('تعطل ماي باي: الطلب يُحفظ ويؤكده المدير مرة واحدة', async () => {
    gate = 'down';
    const o = await buy();
    expect(o.url).toBeUndefined();
    expect(await state(o.order)).toMatchObject({ method: 'manual', whatsapp: '21891' });
    const paid = async () => (await adminPost(ctx('admin/ai', null, { action: 'paid', id: o.order }))).status;
    expect([await paid(), await paid()]).toEqual([200, 409]);
    expect((await q(A)).plan).toBe('sub');
  });
  it('دون سر الإشعار لا نفتح دفعاً لا يمكن تأكيده', async () => {
    db.raw.exec("DELETE FROM settings WHERE key = 'mypay_webhook_secret'");
    expect((await buy()).url).toBeUndefined();
  });
  it('البيع المغلق والمدخلات الخاطئة وكثرة الطلبات', async () => {
    expect((await buy(A, { phone: '123' })).error).toContain('هاتف');
    expect((await buy(A, { plan: 'x' })).error).toBeTruthy();
    for (let i = 0; i < 10; i++) await buy();
    expect((await buy()).error).toContain('طلبات كثيرة');
    db.raw.exec("UPDATE settings SET value = '0' WHERE key = 'ai_sales'");
    expect((await buy(B)).error).toContain('غير متاح');
  });
});

describe('الطلب', () => {
  it('يرفض المدخلات الخاطئة والمواقع الأخرى دون حساب رسالة', async () => {
    for (const b of ['x', 'null', '{}', { messages: [] }, { messages: [{ role: 'system', content: 'a' }] }, { messages: [{ role: 'assistant', content: 'a' }] }, say('ا'.repeat(4001))])
      expect((await chat(ctx('ai/chat', A, b))).status).toBe(400);
    expect((await chat(ctx('ai/chat', A, say(), '1', { origin: 'https://evil.example' }))).status).toBe(403);
    expect((await q(A)).left).toBe(10);
  });
  it('قاعدة معطّلة: لا رد ولا صرف', async () => {
    db.raw.exec('DROP TABLE ai_msgs');
    expect((await ask(A)).status).toBe(503);
  });
  it('المحادثة الطويلة تُقص من أقدمها وتبدأ برسالة المستخدم', () => {
    const t = Array.from({ length: 11 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), content: String(i).padEnd(3000, '.') }));
    const r = trim(t);
    expect(r[0]?.role).toBe('user');
    expect(r.at(-1)?.content).toBe(t.at(-1)?.content);
    expect(r.reduce((n, x) => n + x.content.length, 0)).toBeLessThanOrEqual(12_000);
  });
});

describe('Claude (خادم بديل)', () => {
  let srv: Server;
  let mode: 'ok' | '401' | 'cut' | 'refusal';
  let seen: Record<string, unknown> | null;
  beforeAll(async () => {
    srv = createServer((req, res) => {
      let b = '';
      req.on('data', (c: Buffer) => (b += c.toString()));
      req.on('end', () => {
        seen = JSON.parse(b) as Record<string, unknown>;
        if (mode === '401') return res.writeHead(401, { 'content-type': 'application/json' }).end('{"type":"error","error":{"type":"authentication_error","message":"bad"}}');
        const ev = (e: { type: string }) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const msg = { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } };
        ev({ type: 'message_start', message: msg } as never);
        ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } as never);
        ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'رد حقيقي' } } as never);
        if (mode === 'cut') return void setTimeout(() => res.destroy(), 30);
        ev({ type: 'content_block_stop', index: 0 } as never);
        ev({ type: 'message_delta', delta: { stop_reason: mode === 'refusal' ? 'refusal' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 400 } } as never);
        ev({ type: 'message_stop' });
        res.end();
      });
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  });
  afterAll(() => void srv.close());
  beforeEach(() => {
    mode = 'ok';
    seen = null;
    env = { DB: db, ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` };
  });

  it('يسجّل التكلفة الفعلية بدل الحجز', async () => {
    expect(await ask(A)).toEqual({ status: 200, text: 'رد حقيقي' });
    expect(seen).toMatchObject({ model: 'claude-haiku-5-5', stream: true });
    expect(spent('free')).toEqual({ m: 1000 * 0.1 + 400 * 0.5, n: 1 });
    expect((await q(A)).live).toBe(true);
  });
  it('الرسالة المتقدمة تُحسب من حصة المشتركين بسعرها', async () => {
    await activate(ctx('ai/activate', A, { code: await newSub() }));
    await ask(A, { tier: 'adv' });
    expect(seen).toMatchObject({ model: 'claude-sonnet-5-6' });
    expect(spent('subs').m).toBe(6000);
  });
  it('مفتاح خاطئ: خطأ عربي، ولا تُحسب رسالة ولا تكلفة', async () => {
    mode = '401';
    expect(await ask(A)).toMatchObject({ status: 502 });
    expect(spent('free')).toEqual({ m: 0, n: 0 });
    expect((await q(A)).left).toBe(10);
  });
  it('انقطاع في منتصف الرد: لا تُحسب على المستخدم ويبقى الحجز كتكلفة', async () => {
    mode = 'cut';
    await ask(A);
    expect((await q(A)).left).toBe(10);
    expect(spent('free').m).toBeGreaterThan(1000);
  });
  it('إغلاق المستخدم للرد يُحسب رسالة', async () => {
    const r = await chat(ctx('ai/chat', A, say()));
    await r.body?.cancel();
    await Promise.all(jobs);
    expect((await q(A)).left).toBe(9);
  });
  it('رفض Claude يظهر برسالة مفهومة', async () => {
    mode = 'refusal';
    expect((await ask(A)).text).toContain('لا أستطيع المساعدة');
  });
  it('لا يصل أي طلب إلى Claude بعد السقف', async () => {
    db.raw.exec("INSERT INTO settings VALUES ('ai_cap_free','0')");
    expect((await ask(A)).status).toBe(429);
    expect(seen).toBeNull();
  });
  it('حساب التخزين المؤقت', () => expect(cost({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1000, cache_creation_input_tokens: 1000 }, 'adv')).toBe(2700));
});

describe('التسجيل', () => {
  const who = { name: 'سالم علي', phone: '0912345678', country: 'LY', city: 'سبها' };
  const reg = (uid: string | null, b: object, ip?: string, extra?: Record<string, string>) => register(ctx('ai/register', uid, b, ip, extra));
  const mine = async (uid: string) => ((await (await profile(ctx('ai/register', uid))).json()) as { profile: typeof who | null }).profile;
  const all = async () => ((await (await adminGet(ctx('admin/ai', null))).json()) as { people: Record<string, unknown>[] }).people;
  it('يحفظ ويعدّل ويحذف بيانات الجهاز نفسه فقط', async () => {
    expect(await mine(A)).toBeNull();
    expect((await reg(A, who)).status).toBe(200);
    expect(await mine(A)).toEqual(who);
    expect(await mine(B)).toBeNull();
    await reg(A, { ...who, city: 'غات' });
    expect(await mine(A)).toMatchObject({ city: 'غات' });
    await reg(B, { off: true });
    expect(await mine(A)).not.toBeNull();
    await reg(A, { off: true });
    expect(await mine(A)).toBeNull();
  });
  it('الهاتف نفسه من جهازين شخص واحد بأحدث بيانات', async () => {
    await reg(A, who);
    db.raw.exec('UPDATE ai_users SET ts = ts - 5000, upd = upd - 5000');
    await reg(B, { ...who, city: 'طرابلس' });
    await reg(C, { ...who, phone: '+21612345678', country: 'TN', city: 'صفاقس' });
    const l = await all();
    expect(l).toHaveLength(2);
    expect(l.find((x) => x.phone === who.phone)).toMatchObject({ city: 'طرابلس', country: 'ليبيا', devices: 2, sub: 0 });
    await activate(ctx('ai/activate', B, { code: await newSub() }));
    expect((await all()).find((x) => x.phone === who.phone)).toMatchObject({ sub: 1 });
    await adminPost(ctx('admin/ai', null, { action: 'forget', id: who.phone }));
    expect(await all()).toHaveLength(1);
  });
  it('يرفض الناقص والخطأ والموقع الغريب', async () => {
    for (const bad of [{ name: ' ' }, { phone: '123' }, { country: 'XX' }, { country: 'constructor' }, { city: '' }]) expect((await reg(A, { ...who, ...bad })).status).toBe(400);
    expect((await reg(A, who, '1.1.1.1', { origin: 'https://evil.example' })).status).toBe(403);
    expect(await all()).toHaveLength(0);
  });
  it('100 تسجيل من الشبكة نفسها في اليوم ثم رفض، والتعديل يبقى ممكناً', async () => {
    const id = (n: number) => n.toString(16).padStart(32, '0');
    for (let i = 0; i < 100; i++) expect((await reg(id(i), who)).status).toBe(200);
    expect((await reg(id(100), who)).status).toBe(429);
    expect((await reg(id(5), who)).status).toBe(200);
    expect((await reg(id(100), who, '2.2.2.2')).status).toBe(200);
  });
});
