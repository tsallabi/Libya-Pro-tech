import { useSyncExternalStore } from 'react';
import type { Profile } from './places';

/** حالة التسجيل على هذا الجهاز. 'ask': أول فتح، 'later': أجّل المستخدم التسجيل. البيانات نفسها على الخادم. */
const KEY = 'libyapro.reg';
type Mark = 'ask' | 'later' | 'done';
type State = { mark: Mark; me: Profile | null };
const read = (): Mark => {
  try { const v = localStorage.getItem(KEY); return v === 'later' || v === 'done' ? v : 'ask'; } catch { return 'later'; }
};
let s: State = { mark: read(), me: null };
const subs = new Set<() => void>();
const set = (mark: Mark, me: Profile | null) => {
  s = { mark, me };
  try { localStorage.setItem(KEY, mark); } catch { /* التخزين ممنوع */ }
  subs.forEach((f) => f());
};
export const useProfile = (): State => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => s);
export const later = (): void => set('later', null);

export async function loadProfile(): Promise<void> {
  try {
    const r = await fetch('/api/ai/register');
    if (!r.ok) return;
    const { profile } = (await r.json()) as { profile: Profile | null };
    if (profile) set('done', profile);
    else if (s.mark === 'done') set('later', null); // حُذف من لوحة الإدارة
  } catch { /* دون اتصال: نُبقي الحالة المعروفة */ }
}

/** يعيد رسالة الخطأ، أو null عند النجاح. */
export async function saveProfile(b: Profile | { off: true }): Promise<string | null> {
  try {
    const r = await fetch('/api/ai/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    const v = (await r.json()) as { profile: Profile | null } | { error: string };
    if ('error' in v) return v.error;
    set(v.profile ? 'done' : 'later', v.profile);
    return null;
  } catch {
    return 'لا يوجد اتصال. حاول مرة أخرى.';
  }
}
