/**
 * التقدّم والمحادثات في متصفح المستخدم. نسخة المشترك على الخادم: sync.ts. حد الرسائل على الخادم: src/server/limits.ts
 */
export type Mode = 'coach' | 'free';
export type Msg = { role: 'user' | 'assistant'; text: string } | { role: 'tip'; good: string[]; next: string | null };
export type Conv = { id: string; title: string; mode: Mode; lesson: string | null; msgs: Msg[]; at: number };
export type State = { done: string[]; convs: Conv[] };

export const MAX_CONVS = 100;
const KEY = 'libyapro.v1';

export const EMPTY: State = { done: [], convs: [] };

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
    return { done: strs(v.done), convs };
  } catch {
    return EMPTY;
  }
}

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
/** أحدث دائماً من النسخة السابقة، حتى لو كانت ساعة الجهاز الآخر متقدمة. */
const later = (c: Conv): number => Math.max(Date.now(), c.at + 1);
export const append = (id: string, ...msgs: Msg[]): void => patch(id, (c) => ({ ...c, msgs: [...c.msgs, ...msgs], at: later(c) }));
export const setMode = (id: string, mode: Mode): void => patch(id, (c) => ({ ...c, mode, at: later(c) }));
export function removeConv(id: string): void {
  const s = getState();
  set({ ...s, convs: s.convs.filter((c) => c.id !== id) });
}
/** يضيف ما وصل من الخادم. sent: ما أُرسل للتو؛ إذا تغيّرت محادثة هنا بعد إرسالها تبقى نسختنا. */
export function mergeConvs(put: Conv[], drop: string[], sent: Record<string, number>): void {
  if (!put.length && !drop.length) return;
  const s = getState();
  const map = new Map(s.convs.map((c) => [c.id, c]));
  const changed = (id: string) => { const c = map.get(id); return c && sent[id] !== undefined && c.at > sent[id]; };
  for (const c of put) if (!changed(c.id) && (map.get(c.id)?.at ?? 0) < c.at) map.set(c.id, c);
  for (const id of drop) if (!changed(id)) map.delete(id);
  set({ ...s, convs: [...map.values()].sort((a, b) => b.at - a.at).slice(0, MAX_CONVS) });
}
export const clearConvs = (): void => set({ ...getState(), convs: [] });
export const resetProgress = (): void => set({ ...getState(), done: [] });
