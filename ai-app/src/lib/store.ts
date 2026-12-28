/**
 * التقدّم والمحادثات في متصفح المستخدم فقط (المرحلة الأولى).
 * المرحلة الثالثة تنقلها إلى الخادم خلف الدوال نفسها، ومعها الحد اليومي الحقيقي.
 */
export type Mode = 'coach' | 'free';
export type Msg = { role: 'user' | 'assistant'; text: string } | { role: 'tip'; good: string[]; next: string | null };
export type Conv = { id: string; title: string; mode: Mode; lesson: string | null; msgs: Msg[]; at: number };
export type State = { done: string[]; convs: Conv[]; used: { day: string; count: number } };

export const DAILY_LIMIT = 20;
export const MAX_CONVS = 30;
const KEY = 'libyapro.v1';

export const EMPTY: State = { done: [], convs: [], used: { day: '', count: 0 } };

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function msg(v: unknown): Msg | null {
  if (!obj(v)) return null;
  if ((v.role === 'user' || v.role === 'assistant') && typeof v.text === 'string') return { role: v.role, text: v.text };
  if (v.role === 'tip') return { role: 'tip', good: strs(v.good), next: typeof v.next === 'string' ? v.next : null };
  return null;
}

/** يقرأ ما حُفظ سابقاً، ويتجاهل أي جزء تالف بدل أن يتعطّل التطبيق. */
export function parse(raw: string | null): State {
  if (!raw) return EMPTY;
  try {
    const v: unknown = JSON.parse(raw);
    if (!obj(v)) return EMPTY;
    const convs = (Array.isArray(v.convs) ? v.convs : []).flatMap((c: unknown): Conv[] =>
      obj(c) && typeof c.id === 'string'
        ? [{
            id: c.id,
            title: typeof c.title === 'string' ? c.title : 'محادثة',
            mode: c.mode === 'free' ? 'free' : 'coach',
            lesson: typeof c.lesson === 'string' ? c.lesson : null,
            msgs: (Array.isArray(c.msgs) ? c.msgs : []).map(msg).filter((m): m is Msg => m !== null),
            at: typeof c.at === 'number' ? c.at : 0,
          }]
        : [],
    );
    const u = obj(v.used) ? v.used : {};
    return {
      done: strs(v.done),
      convs,
      used: { day: typeof u.day === 'string' ? u.day : '', count: typeof u.count === 'number' ? u.count : 0 },
    };
  } catch {
    return EMPTY;
  }
}

export const dayOf = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export const leftToday = (s: State, now = new Date()): number =>
  Math.max(0, DAILY_LIMIT - (s.used.day === dayOf(now) ? s.used.count : 0));

let state: State | null = null;
const subs = new Set<() => void>();

const read = (): State => {
  try {
    return parse(localStorage.getItem(KEY));
  } catch {
    return EMPTY;
  }
};
export const getState = (): State => (state ??= read());

function set(next: State): void {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // التخزين ممنوع أو ممتلئ: يبقى التطبيق يعمل حتى إغلاق الصفحة.
  }
  subs.forEach((f) => f());
}

export function subscribe(f: () => void): () => void {
  subs.add(f);
  const other = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    state = null;
    f();
  };
  window.addEventListener('storage', other);
  return () => {
    subs.delete(f);
    window.removeEventListener('storage', other);
  };
}

export function complete(slug: string): void {
  const s = getState();
  if (!s.done.includes(slug)) set({ ...s, done: [...s.done, slug] });
}

export function createConv(c: { mode: Mode; lesson: string | null; text: string }): string {
  const s = getState();
  const id = Math.random().toString(36).slice(2, 10);
  const title = c.text.length > 44 ? `${c.text.slice(0, 44).trimEnd()}…` : c.text;
  const conv: Conv = { id, title, mode: c.mode, lesson: c.lesson, msgs: [{ role: 'user', text: c.text }], at: Date.now() };
  set({ ...s, convs: [conv, ...s.convs].slice(0, MAX_CONVS) });
  return id;
}

const patch = (id: string, f: (c: Conv) => Conv): void => {
  const s = getState();
  const c = s.convs.find((x) => x.id === id);
  if (c) set({ ...s, convs: [f(c), ...s.convs.filter((x) => x.id !== id)] });
};
export const append = (id: string, ...msgs: Msg[]): void => patch(id, (c) => ({ ...c, msgs: [...c.msgs, ...msgs], at: Date.now() }));
export const setMode = (id: string, mode: Mode): void => patch(id, (c) => ({ ...c, mode }));
export function removeConv(id: string): void {
  const s = getState();
  set({ ...s, convs: s.convs.filter((c) => c.id !== id) });
}
export const clearConvs = (): void => set({ ...getState(), convs: [] });
export const resetProgress = (): void => set({ ...getState(), done: [] });

export function countMessage(now = new Date()): void {
  const s = getState();
  const day = dayOf(now);
  set({ ...s, used: { day, count: (s.used.day === day ? s.used.count : 0) + 1 } });
}
