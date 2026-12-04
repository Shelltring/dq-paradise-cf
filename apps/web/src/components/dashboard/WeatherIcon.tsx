import type { ReactNode } from 'react';

export type WeatherIconKind =
  | 'sun'
  | 'partly'
  | 'cloud'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'thunder';

export function weatherIconKind(code: number): WeatherIconKind {
  if (code === 0) return 'sun';
  if (code === 1) return 'partly';
  if (code === 2 || code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if (code >= 61 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain';
  if (code >= 85 && code <= 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'cloud';
}

const icons: Record<WeatherIconKind, ReactNode> = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19" />
    </>
  ),
  partly: (
    <>
      <circle cx="8.5" cy="8.5" r="2.6" />
      <path d="M8.5 3.4v1.4M3.4 8.5h1.4M4.9 4.9l1 1M12.1 4.9l-1 1" />
      <path d="M8.8 19.5h8.4a3.3 3.3 0 0 0 .4-6.6 4.8 4.8 0 0 0-9.2 1.3 2.7 2.7 0 0 0 .4 5.3Z" />
    </>
  ),
  cloud: <path d="M7 18.5h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.4A2.95 2.95 0 0 0 7 18.5Z" />,
  fog: (
    <>
      <path d="M7 15h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.4A2.95 2.95 0 0 0 7 15Z" />
      <path d="M5.5 19h13M8 21.5h8" />
    </>
  ),
  drizzle: (
    <>
      <path d="M7 15h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.4A2.95 2.95 0 0 0 7 15Z" />
      <path d="M9 18.5v1.5M13 18.5v1.5M17 18.5v1.5" />
    </>
  ),
  rain: (
    <>
      <path d="M7 14.5h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.4A2.95 2.95 0 0 0 7 14.5Z" />
      <path d="M9 17.5l-1 2.5M13 17.5l-1 2.5M17 17.5l-1 2.5" />
    </>
  ),
  snow: (
    <>
      <path d="M7 14.5h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.4A2.95 2.95 0 0 0 7 14.5Z" />
      <path d="M9 18v2M9 19h.01M13 18v2M13 19h.01M17 18v2M17 19h.01" />
    </>
  ),
  thunder: (
    <>
      <path d="M7 14.5h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.4A2.95 2.95 0 0 0 7 14.5Z" />
      <path d="m13 16.5-2 3h3l-2 3.5" />
    </>
  ),
};

export function WeatherIcon({ code, size = 20 }: { code: number; size?: number }) {
  const kind = weatherIconKind(code);
  return (
    <span className={`weather-icon weather-icon--${kind}`}>
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {icons[kind]}
      </svg>
    </span>
  );
}
