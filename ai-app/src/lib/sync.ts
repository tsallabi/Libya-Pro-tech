/**
 * حفظ محادثات المشترك على الخادم لتظهر على جهازيه. مغلق حتى يفعّله المستخدم على كل جهاز.
 * seen: وقت آخر نسخة متفق عليها مع الخادم لكل محادثة. ما يختلف عنه تغيّر هنا، وما غاب حُذف هنا.
 */
import { useSyncExternalStore } from 'react';
import { getState, mergeConvs, parse, subscribe, type Conv } from './store';

const KEY = 'libyapro.sync';
const PUSH = 10;
const MAX_DATA = 200_000;
type Sync = { on: boolean; sub: number | null; rev: number; seen: Record<string, number> };
const OFF: Sync = { on: false, sub: null, rev: 0, seen: {} };
type Item = { id: string; at: number; data: string | null };

function load(): Sync {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Sync> | null;
    return v?.on ? { on: true, sub: v.sub ?? null, rev: v.rev ?? 0, seen: v.seen ?? {} } : OFF;
  } catch {
    return OFF;
  }
}
let on = load().on;
const subs = new Set<() => void>();
function save(s: Sync): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* التخزين ممنوع: لا حفظ */ }
  on = s.on;
  subs.forEach((f) => f());
}
export const useSyncOn = (): boolean => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => on);
export const stopSync = (): void => save(OFF);

function changes(s: Sync): Item[] {
  const { convs } = getState();
  const here = new Set(convs.map((c) => c.id));
  return [
    ...convs.filter((c) => s.seen[c.id] !== c.at).map((c) => ({ id: c.id, at: c.at, data: JSON.stringify(c) })).filter((x) => x.data.length <= MAX_DATA),
    ...Object.keys(s.seen).filter((id) => !here.has(id)).map((id) => ({ id, at: Math.max(Date.now(), s.seen[id]! + 1), data: null })),
  ];
}

const post = (b: object) => fetch('/api/ai/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

async function round(): Promise<string | null> {
  for (let i = 0; i < 40; i++) {
    const s = load();
    if (!s.on) return null;
    const all = changes(s);
    const push = all.slice(0, PUSH);
    const r = await post({ sub: s.sub, rev: s.rev, push });
    if (r.status === 409) stopSync();
    const v = (await r.json()) as { sub: number; rev: number; items: Item[]; more?: boolean } | { error: string };
    if ('error' in v) return v.error;
    if (!load().on) return null; // أوقفه المستخدم أثناء الطلب
    const seen = { ...s.seen };
    for (const x of push) if (x.data) seen[x.id] = x.at; else delete seen[x.id];
    const put: Conv[] = [];
    const drop: string[] = [];
    for (const x of v.items) {
      const c = x.data ? parse(`{"convs":[${x.data}]}`).convs[0] : undefined;
      if (c) { seen[x.id] = x.at; put.push({ ...c, id: x.id, at: x.at }); } else { delete seen[x.id]; drop.push(x.id); }
    }
    save({ on: true, sub: v.sub, rev: v.rev, seen });
    mergeConvs(put, drop, Object.fromEntries(push.map((x) => [x.id, x.at])));
    if (!v.more && all.length <= PUSH) return null;
  }
  return null;
}

let running: Promise<string | null> | null = null;
/** يعيد رسالة الخطأ، أو null عند النجاح. */
export function syncNow(): Promise<string | null> {
  return (running ??= round().catch(() => 'لا يوجد اتصال. حاول مرة أخرى.').finally(() => { running = null; }));
}
export async function startSync(): Promise<string | null> {
  save({ ...OFF, on: true });
  const e = await syncNow();
  if (e) stopSync();
  return e;
}
/** يحذف النسخ من الخادم. المحادثات على الأجهزة لا تتأثر. */
export async function wipeSync(): Promise<string | null> {
  await running;
  try {
    const r = await post({ wipe: true });
    if (!r.ok) return ((await r.json()) as { error: string }).error;
    stopSync();
    return null;
  } catch {
    return 'لا يوجد اتصال. حاول مرة أخرى.';
  }
}

export function watchSync(): void {
  let t = 0;
  const later = (ms: number) => { clearTimeout(t); t = window.setTimeout(() => void syncNow(), ms); };
  if (on) later(0);
  subscribe(() => { if (on && changes(load()).length) later(1200); });
  document.addEventListener('visibilitychange', () => { if (on && document.visibilityState === 'visible') later(0); });
  addEventListener('online', () => { if (on) later(0); });
}
