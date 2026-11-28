// 線條圖示（取代 emoji）。全部用 currentColor，跟著文字顏色走。
const base = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
const I = ({ size, children, ...rest }) => (
  <svg {...base} width={size || base.width} height={size || base.height} aria-hidden="true" {...rest}>
    {children}
  </svg>
);

export const IconToday = (p) => (
  <I {...p}>
    <path d="M12 3c2.5 3 4.5 5.4 4.5 8.5a4.5 4.5 0 0 1-9 0c0-1.6.7-3 1.8-4.2.2 1.2 1 2.2 2.2 2.4C11 7.6 11.2 5.2 12 3Z" />
    <path d="M5 21h14" />
  </I>
);
export const IconFoods = (p) => (
  <I {...p}>
    <path d="M8 6h12M8 12h12M8 18h12" />
    <path d="M4 6h.01M4 12h.01M4 18h.01" />
  </I>
);
export const IconWorkout = (p) => (
  <I {...p}>
    <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
  </I>
);
export const IconSettings = (p) => (
  <I {...p}>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </I>
);
export const IconPin = (p) => (
  <I {...p}>
    <path d="M12 21s-6-5.3-6-10.5a6 6 0 0 1 12 0C18 15.7 12 21 12 21Z" />
    <circle cx="12" cy="10.5" r="2" />
  </I>
);
export const IconStar = ({ filled, ...p }) => (
  <I {...p} fill={filled ? 'currentColor' : 'none'}>
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z" />
  </I>
);
export const IconCheck = (p) => (
  <I {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </I>
);
export const IconClose = (p) => (
  <I {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </I>
);
export const IconSync = (p) => (
  <I {...p}>
    <path d="M20 12a8 8 0 0 1-14.3 4.9M4 12A8 8 0 0 1 18.3 7.1" />
    <path d="M18.5 3v4.3h-4.3M5.5 21v-4.3h4.3" />
  </I>
);
export const IconAlert = (p) => (
  <I {...p}>
    <path d="M12 8v5M12 16.5h.01" />
    <circle cx="12" cy="12" r="9" />
  </I>
);
export const IconOffline = (p) => (
  <I {...p}>
    <path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4-2.4M19 13a10 10 0 0 0-2.3-1.6M2 9.5a15 15 0 0 1 4.5-2.8M22 9.5A15 15 0 0 0 11 5.1M12 20h.01" />
  </I>
);
export const IconDevice = (p) => (
  <I {...p}>
    <rect x="7" y="3" width="10" height="18" rx="2" />
    <path d="M11 18h2" />
  </I>
);
export const IconEdit = (p) => (
  <I {...p}>
    <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
  </I>
);
export const IconChevron = ({ dir = 'right', ...p }) => (
  <I {...p} style={{ transform: { left: 'rotate(180deg)', up: 'rotate(-90deg)', down: 'rotate(90deg)' }[dir] }}>
    <path d="m9 6 6 6-6 6" />
  </I>
);
export const IconPlus = (p) => (
  <I {...p}>
    <path d="M12 5v14M5 12h14" />
  </I>
);
