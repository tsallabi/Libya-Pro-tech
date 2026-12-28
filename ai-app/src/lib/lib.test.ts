import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LESSONS, PATHS, nextLesson } from '../content/lessons';
import { coach, coachTurn, privacyWarning } from './coach';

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
    expect(coach('اكتب إعلاناً من سطر واحد', ['format']).next).toBeNull();
    expect(coach('لخّصه في جملة واحدة', ['format']).next).toBeNull();
    expect(coach('اكتبها بأُسْلُوب ودود', ['tone']).next).toBeNull();
    expect(coach('اكتبها باسلوب ودود', ['tone']).next).toBeNull();
  });
  const AD = 'تخفيض 20% على كل الملابس في طرابلس.';
  it.each(['اجعله أقصر، واذكر كلمة طرابلس', 'اختصره', 'ترجمها إلى الإنجليزية', 'أضف رقم الهاتف', 'طيب، اكتبه بلهجة ليبية', 'السطر الثاني طويل', 'اشرح لي أكثر', 'لماذا؟', 'أعد كتابته بأسلوب رسمي'])(
    'متابعة لا تُطلب منها تفاصيل: %s', (t) => expect(coachTurn(t, AD)).toEqual({ good: [expect.stringContaining('الرد السابق')], next: null }));
  it.each(['حسّنه', 'غيّره', 'لم يعجبني', 'أعد كتابته', 'مرة أخرى'])(
    'تعديل غامض: %s', (t) => expect(coachTurn(t, AD)?.next).toContain('ما الذي تريد تغييره'));
  it.each(['شكراً', 'تمام، بارك الله فيك', 'نعم'])('بلا ملاحظة: %s', (t) => expect(coachTurn(t, AD)).toBeNull());
  it('جواب قصير عن سؤال المساعد بلا ملاحظة', () => expect(coachTurn('محل ملابس نسائية', 'ما نوع محلك؟')).toBeNull());
  it.each(['اكتب إعلان', 'ترجمة كلمة كتاب', 'لماذا السماء زرقاء؟', 'غيرت سيارتي', 'كيف أتعلم البرمجة'])(
    'سؤال جديد داخل المحادثة يُقيّم كالمعتاد: %s', (t) => expect(coachTurn(t, AD)).toEqual(coach(t)));
  it('أول رسالة تُقيّم كالمعتاد', () => expect(coachTurn('اجعله أقصر', null)).toEqual(coach('اجعله أقصر')));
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
  it('الحذف لا يمس التقدّم', async () => {
    const s = await import('./store');
    s.complete('privacy');
    s.createConv({ mode: 'free', lesson: null, text: 'سلام' });
    s.clearConvs();
    expect(s.getState().convs).toEqual([]);
    expect(s.getState().done).toEqual(['privacy']);
  });
});
