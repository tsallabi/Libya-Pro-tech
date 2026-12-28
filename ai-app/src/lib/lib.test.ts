import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LESSONS, PATHS, nextLesson } from '../content/lessons';
import { coach, privacyWarning } from './coach';
import { chat as POST } from '../server/chat';

describe('الدروس', () => {
  it('الأعداد تطابق الخطة', () => {
    expect(PATHS.reduce((n, p) => n + p.count, 0)).toBe(27);
    expect(PATHS.filter((p) => p.release === 1).reduce((n, p) => n + p.count, 0)).toBe(16);
    expect(LESSONS).toHaveLength(6);
    expect(new Set(LESSONS.map((l) => l.slug)).size).toBe(6);
  });
  it('لكل سؤال إجابة صحيحة واحدة', () => {
    for (const l of LESSONS) expect(l.quiz.options.filter((o) => o.ok)).toHaveLength(1);
  });
  it('نص التمرين يحقق ما يطلبه الدرس، وتمرين الخصوصية وحده يطلق التحذير', () => {
    for (const l of LESSONS) {
      expect(coach(l.exercise.starter, l.exercise.wants).next, l.slug).toBeNull();
      expect(privacyWarning(l.exercise.starter) !== null, l.slug).toBe(l.slug === 'privacy');
    }
  });
  it('السؤال القوي أفضل من الضعيف', () => {
    const c = LESSONS.find((l) => l.slug === 'clear-question')!.compare;
    expect(coach(c.strong).good.length).toBeGreaterThan(coach(c.weak).good.length);
  });
  it('الدرس التالي هو أول درس غير مكتمل', () => {
    expect(nextLesson([])?.slug).toBe('what-is-ai');
    expect(nextLesson(['what-is-ai', 'first-chat'])?.slug).toBe('can-and-cannot');
    expect(nextLesson(LESSONS.map((l) => l.slug))).toBeUndefined();
  });
});

describe('المدرّب', () => {
  it('يقرأ الأرقام المشرقية والتشكيل والهمزات بالطريقة نفسها', () => {
    expect(coach('لخّص النص في ٣ أسطر', ['format']).next).toBeNull();
    expect(coach('اكتبها بأُسْلُوب ودود', ['tone']).next).toBeNull();
    expect(coach('اكتبها باسلوب ودود', ['tone']).next).toBeNull();
  });
  it('يقترح خطوة واحدة فقط', () => {
    expect(coach('اكتب إعلان')).toEqual({ good: [], next: expect.stringContaining('تفصيلاً') });
  });
  it.each(['رقمي 4000 1234 5678 9010', 'رقمي ٤٠٠٠١٢٣٤٥٦٧٨٩٠١٠', 'الرقم الوطني 119850123456', 'كلمة السر: abc123', 'الرقم السري هو 1234'])(
    'يحذّر من: %s', (t) => expect(privacyWarning(t)).not.toBeNull());
  it.each(['رقم هاتفي 0912345678', 'كيف أختار كلمة السر القوية؟', 'ميزانيتي 1500 دينار لسنة 2026', 'اترك مكاناً فارغاً لرقم الحساب'])(
    'لا يحذّر من: %s', (t) => expect(privacyWarning(t)).toBeNull());
});

describe('الحفظ', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    vi.resetModules();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
  });
  it('بيانات تالفة لا توقف التطبيق', async () => {
    const { parse, EMPTY } = await import('./store');
    for (const bad of ['{', 'null', '5', '[]', '{"done":3,"convs":{},"used":null}']) expect(parse(bad)).toEqual(EMPTY);
    expect(parse('{"convs":[{"id":"a","msgs":[null,{"role":"user","text":"x"}]},7]}').convs[0].msgs).toEqual([{ role: 'user', text: 'x' }]);
  });
  it('يعمل عندما يكون التخزين ممنوعاً', async () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } });
    const s = await import('./store');
    s.complete('what-is-ai');
    expect(s.getState().done).toEqual(['what-is-ai']);
  });
  it('الحد اليومي 20 ويتجدد في اليوم التالي', async () => {
    const s = await import('./store');
    const d = new Date(2026, 11, 28, 23, 50);
    for (let i = 0; i < 20; i++) s.countMessage(d);
    expect(s.leftToday(s.getState(), d)).toBe(0);
    expect(s.leftToday(s.getState(), new Date(2026, 11, 29, 0, 5))).toBe(20);
  });
  it('الحذف لا يمس التقدّم', async () => {
    const s = await import('./store');
    s.complete('privacy');
    s.createConv({ mode: 'free', lesson: null, text: 'سلام' });
    s.clearConvs();
    expect(s.getState().convs).toEqual([]);
    expect(s.getState().done).toEqual(['privacy']);
  });
});

describe('/api/ai/chat', () => {
  const post = (b: string) => POST(new Request('http://x/api/ai/chat', { method: 'POST', body: b }));
  it('يرفض المدخلات الخاطئة برسالة عربية', async () => {
    const long = JSON.stringify({ messages: [{ role: 'user', content: 'ا'.repeat(4001) }] });
    for (const b of ['x', 'null', '{}', '{"messages":[]}', '{"messages":[{"role":"system","content":"a"}]}', '{"messages":[{"role":"assistant","content":"a"}]}', long]) {
      const r = await post(b);
      expect(r.status).toBe(400);
      expect((await r.json()).error).toMatch(/الرسالة/);
    }
  });
  it('يعلن أن الرد تجريبي', async () => {
    const r = await post(JSON.stringify({ messages: [{ role: 'user', content: 'سلام' }] }));
    expect(await r.text()).toContain('وضع تجريبي');
  });
});
