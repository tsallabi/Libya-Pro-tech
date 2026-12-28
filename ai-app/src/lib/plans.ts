/** أرقام الخطة المعتمدة. يقرأها الخادم والشاشات من هنا فقط. */
export const FREE = { perDay: 10 } as const;
export const SUB = { perDay: 100, perMonth: 1500, advPerMonth: 30, devices: 2, maxMicro: 3_000_000 } as const;
export const PLANS = {
  m1: { title: 'شهر', days: 30, lyd: 50 },
  m3: { title: '3 أشهر', days: 90, lyd: 120 },
} as const;
export type PlanId = keyof typeof PLANS;
export type Tier = 'basic' | 'adv';

/** ما يعرضه التطبيق للمستخدم عن حصته. */
export type Quota = {
  plan: 'free' | 'sub';
  left: number;
  of: number;
  advLeft: number;
  ends: number | null;
  /** سبب إغلاق الدردشة رغم بقاء رسائل، مثل امتلاء السقف العام. */
  closed: string | null;
  /** false: الردود تجريبية لأن المفتاح غير مضاف. */
  live: boolean;
  /** يفتح المدير بيع الاشتراك من لوحة الإدارة. */
  sales: boolean;
};
