const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  lessons: 'M4 5h7v15H4zM13 5h7v15h-7z',
  chat: 'M4 5h16v11H10l-5 4v-4H4z',
  me: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c0-5 4-7 8-7s8 2 8 7z',
  check: 'M9.5 18.3L3.6 12.4l2-2 3.9 3.9 8.9-8.9 2 2z',
  trash: 'M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z',
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
/** علامة الموقع (assets/favicon.svg) داخل فقاعة محادثة. */
export const Logo = () => (
  <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#0B0B0C"/>
    <path d="M12 7h8a5 5 0 0 1 5 5v7a5 5 0 0 1-5 5h-6.5L9 27.5V23.4A5 5 0 0 1 7 19v-7a5 5 0 0 1 5-5z" fill="none" stroke="rgba(255,255,255,.4)" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="M11.8 11v8.8h4.2v-3.7h4.2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="20.2" cy="16.1" r="1.7" fill="#fff"/>
  </svg>
);
