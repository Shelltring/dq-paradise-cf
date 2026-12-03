import type { ReactNode } from 'react';

const icons: Record<string, ReactNode> = {
  utensils: (
    <>
      <path d="M7 3v7M4.5 3v4a2.5 2.5 0 0 0 5 0V3M7 10v11" />
      <path d="M16 3c-2 2-2.5 5-2.5 8H18V3M18 11v10" />
    </>
  ),
  home: <path d="m3 11 9-7 9 7M5.5 9.5V21h13V9.5M9.5 21v-6h5v6" />,
  transport: (
    <>
      <path d="M4 16V8l2-4h12l2 4v8M4 12h16M7 16h.01M17 16h.01" />
      <path d="M4 16v3h3v-3M17 16v3h3v-3" />
    </>
  ),
  shopping: <path d="M5 8h14l-1 13H6L5 8Zm4 1V6a3 3 0 0 1 6 0v3" />,
  gift: (
    <>
      <path d="M4 10h16v11H4zM3 7h18v4H3zM12 7v14" />
      <path d="M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0" />
    </>
  ),
  salary: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M6 9h.01M18 15h.01" />
    </>
  ),
  coffee: (
    <>
      <path d="M4 8h13v8a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Z" />
      <path d="M17 10h2a2.5 2.5 0 0 1 0 5h-2M7 3v2M11 3v2M15 3v2" />
    </>
  ),
  heart: <path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 1 0-7.1 7.1L12 21l8.8-8.1a5 5 0 0 0 0-7.1Z" />,
  book: <path d="M4 5a3 3 0 0 1 3-2h5v18H7a3 3 0 0 0-3 3V5Zm16 0a3 3 0 0 0-3-2h-5v18h5a3 3 0 0 1 3 3V5Z" />,
  medical: (
    <>
      <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z" />
    </>
  ),
  phone: (
    <>
      <rect x="6" y="2" width="12" height="20" rx="3" />
      <path d="M10 5h4M11 18h2" />
    </>
  ),
  pet: (
    <>
      <circle cx="7" cy="8" r="2.2" />
      <circle cx="12" cy="5.5" r="2.2" />
      <circle cx="17" cy="8" r="2.2" />
      <path d="M6 15c0-3 3-5 6-5s6 2 6 5c0 3-3 5-6 5s-6-2-6-5Z" />
    </>
  ),
  travel: <path d="m2 12 19-8-5 17-4-7-7-2 3-2 5 4 3-7" />,
  sport: (
    <>
      <circle cx="15" cy="4.5" r="2" />
      <path d="m13.5 8.5-3 4 3 2 1 6M12 12l-4 2M14 14l4 2M9.5 21l2-3" />
    </>
  ),
  cosmetics: (
    <>
      <rect x="7" y="10" width="7" height="11" rx="2" />
      <path d="M8.5 10V6.5L11 3l2.5 3.5V10M10 10V6.5h2.5" />
    </>
  ),
  clothes: <path d="m8 4-4 3 2 4 2-1v10h8V10l2 1 2-4-4-3c-1 2-4 2-6 0Z" />,
  vip: (
    <>
      <path d="m3 8 5 4 4-7 4 7 5-4-2 11H5L3 8Z" />
      <path d="M7 20h10" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
};

export function CategoryIcon({ iconKey, colorKey }: { iconKey: string; colorKey: string }) {
  return (
    <span
      className="category-icon"
      aria-hidden="true"
      style={{
        color: `var(--color-${colorKey})`,
        background: `color-mix(in srgb, var(--color-${colorKey}) 14%, transparent)`,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {icons[iconKey] ?? icons.more}
      </svg>
    </span>
  );
}
