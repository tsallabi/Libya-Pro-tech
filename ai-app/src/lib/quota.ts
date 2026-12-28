import { useSyncExternalStore } from 'react';
import type { Quota } from './plans';
import { stopSync } from './sync';

/** حصة المستخدم كما يحسبها الخادم. null: لم تصل بعد أو لا يوجد اتصال. */
let q: Quota | null = null;
const subs = new Set<() => void>();
const set = (v: Quota) => { q = v; subs.forEach((f) => f()); };

export async function refreshQuota(): Promise<void> {
  // الشبكة قد تتعثر لحظة: ثلاث محاولات، ثم محاولة عند عودة الاتصال (main.tsx)
  for (const wait of [1000, 3000, 0]) {
    try {
      const r = await fetch('/api/ai/me');
      if (r.ok) return set((await r.json()) as Quota);
    } catch {
      // دون اتصال: نُبقي آخر حصة معروفة، والخادم يتحقق عند الإرسال.
    }
    if (wait) await new Promise((f) => setTimeout(f, wait));
  }
}

/** يعيد رسالة الخطأ، أو null عند النجاح. */
async function activation(body: { code: string } | { off: true }): Promise<string | null> {
  try {
    const r = await fetch('/api/ai/activate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const v = (await r.json()) as Quota | { error: string };
    if ('error' in v) return v.error;
    stopSync(); // المحادثات تتبع الاشتراك: يفعّل المستخدم الحفظ من جديد
    set(v);
    return null;
  } catch {
    return 'لا يوجد اتصال. حاول مرة أخرى.';
  }
}
export const activate = (code: string) => activation({ code });
export const deactivate = () => activation({ off: true });

export const useQuota = (): Quota | null =>
  useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => q);
