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
export const Logo = () => (
  <svg width="30" height="34" viewBox="0 0 28 32" aria-hidden="true">
    <path d="M1 31V14a13 13 0 0 1 26 0v17z" fill="#0a62a3" />
    <path d="M7 25V15a7 7 0 0 1 14 0v6h-9z" fill="#fff" />
    <circle cx="14" cy="15" r="2.4" fill="#c9185f" />
  </svg>
);
