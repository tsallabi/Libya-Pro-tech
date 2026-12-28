import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

/** كل الروابط داخل التطبيق تبدأ من هنا: libyaprotech.com/ai/ */
export const BASE = '/ai';
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

const here = () => location.pathname + location.search;
let current = here();
window.addEventListener('popstate', () => { current = here(); emit(); });

export const href = (to: string): string => BASE + to;

export function go(to: string): void {
  history.pushState(null, '', href(to));
  current = here();
  emit();
  scrollTo(0, 0);
  document.getElementById('main')?.focus({ preventScroll: true });
}
/** يحدّث العنوان دون إعادة رسم الصفحة، فلا ينقطع رد يُكتب الآن. */
export const replaceQuietly = (to: string): void => history.replaceState(null, '', href(to));

export function useRoute(): { path: string; query: URLSearchParams } {
  const u = new URL(useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f); }, () => current), location.origin);
  return { path: u.pathname.slice(BASE.length).replace(/\.html$/, '').replace(/\/+$/, '') || '/', query: u.searchParams };
}

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string };
export function Link({ href: to, ...rest }: Props) {
  const click = (e: MouseEvent) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };
  return <a {...rest} href={href(to)} onClick={click} />;
}
