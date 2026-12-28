/** المدرّب: ملاحظات على طريقة كتابة السؤال. قواعد بسيطة تعمل داخل المتصفح، دون إرسال النص إلى أي مكان. */
export type Want = 'who' | 'detail' | 'format' | 'tone' | 'verify';
export type Coaching = { good: string[]; next: string | null };

/** يوحّد الأرقام والهمزات ويحذف التشكيل، ليُقرأ «أُسلوب» و«اسلوب» بالطريقة نفسها. */
export const normalize = (s: string): string =>
  s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();

export const words = (s: string): number => (normalize(s).match(/[\p{L}\p{N}]+/gu) ?? []).length;

const RULES: Record<Want, { test: (t: string, raw: string) => boolean; good: string; next: string }> = {
  detail: {
    test: (_t, raw) => words(raw) >= 9,
    good: 'أعطيت تفاصيل كافية ليفهم طلبك',
    next: 'أضف تفصيلاً أو اثنين: المكان، أو المنتج، أو سبب الطلب.',
  },
  who: {
    test: (t) =>
      /(^|[ ،.])(انا|لاني|لمحل|لزبا|لزبون|لطلاب|لطالب|لطفل|لابن|لابني|لبنتي|لمدير|لاصدقا|لصديق|لشرك|لمبتد|للمبتد|للزبا|للطلاب|للاطفال|لفيسبوك|للمصرف|لموظف|لوظيف|الي (جار|مدير|صديق|زبون|معلم|شرك|استاذ))/.test(t),
    good: 'وضّحت لمن هذا الكلام',
    next: 'اذكر من أنت أو لمن هذا الكلام، مثل: لزبائن محلي، أو لطالب في الثانوية.',
  },
  tone: {
    test: (t) => /(اسلوب|بسيط|ودود|رسمي|مرح|لهج|لبق|محترم|مختصر|بلطف|الطف)/.test(t),
    good: 'حدّدت الأسلوب',
    next: 'حدّد الأسلوب الذي تريده: بسيط، أو ودود، أو رسمي.',
  },
  format: {
    test: (t) => /(\d+ ?(سطر|اسطر|نقاط|نقط|كلم|جمل|فقر|خطو|افكار|امثل)|سطرين|نقطتين|جدول|قائم|نقاط|خطوات|فقرة)/.test(t),
    good: 'طلبت شكلاً أو طولاً واضحاً للرد',
    next: 'حدّد شكل الرد أو طوله، مثل: في 3 أسطر، أو في جدول.',
  },
  verify: {
    test: (t) => /(تاكد|اتحقق|تحقق|مصدر|مصادر|اراجع|طبيب|مختص|رسمية)/.test(t),
    good: 'طلبت ما يساعدك على التحقق',
    next: 'اطلب منه أن يذكر ما يجب التأكد منه عند جهة رسمية أو مختص.',
  },
};

const DEFAULT_WANTS: Want[] = ['detail', 'who', 'format', 'tone'];

export function coach(text: string, wants: Want[] = DEFAULT_WANTS): Coaching {
  const t = normalize(text);
  const good: string[] = [];
  let next: string | null = null;
  for (const w of wants) {
    if (RULES[w].test(t, text)) good.push(RULES[w].good);
    else next ??= RULES[w].next;
  }
  return { good, next };
}

/** تحذير قبل الإرسال إن بدا النص حاملاً رقماً بنكياً أو وطنياً أو كلمة سر. */
export function privacyWarning(text: string): string | null {
  const t = normalize(text);
  const longNumber = (t.match(/\d(?:[ -]?\d){11,}/g) ?? []).length > 0;
  if (longNumber) return 'في رسالتك رقم طويل يشبه رقم بطاقة أو حساب أو رقماً وطنياً.';
  if (/(كلمة السر|كلمة المرور|كلمه السر|الرقم السري|الرمز السري|باسورد|password|cvv|\bpin\b)\s*(هي|هو|:|=|is)?\s*[:=]?\s*[A-Za-z0-9@#$!%*]{3,}/i.test(t))
    return 'في رسالتك ما يشبه كلمة سر أو رقماً سرياً.';
  return null;
}
