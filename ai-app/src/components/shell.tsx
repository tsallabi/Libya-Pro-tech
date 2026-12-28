import { Link } from '../router';
import type { ReactNode } from 'react';
import { Icon, Logo, type IconName } from './icons';

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'الرئيسية', icon: 'home' },
  { href: '/lessons', label: 'الدروس', icon: 'lessons' },
  { href: '/chat', label: 'الدردشة', icon: 'chat' },
  { href: '/me', label: 'حسابي', icon: 'me' },
];

export function Shell({ path, children }: { path: string; children: ReactNode }) {
  const on = (h: string) => (h === '/' ? path === '/' : path.startsWith(h) || (h === '/me' && path === '/subscribe'));
  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>انتقل إلى المحتوى</a>
      <header className="brand">
        <Link href="/"><Logo /><b>ليبيا برو AI</b></Link>
      </header>
      <nav className="nav" aria-label="التنقل الرئيسي">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={on(n.href) ? 'page' : undefined}>
            <Icon name={n.icon} />{n.label}
          </Link>
        ))}
      </nav>
      <main id="main" tabIndex={-1}>{children}</main>
    </div>
  );
}
