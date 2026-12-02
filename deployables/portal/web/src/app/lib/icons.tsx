// The drafts' icons (design-drafts/chrome.js ICONS) as components. Same SVG markup, so the drafts' CSS applies.
import type { ReactNode } from 'react';

type SvgProps = { size?: number; width?: number; strokeWidth?: number; children: ReactNode; className?: string };

// The drafts' S(): a 24-grid stroke icon in currentColor
export function S({ size = 24, strokeWidth, children, className }: SvgProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={strokeWidth}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const Icon = {
  back: () => (
    <S size={22} strokeWidth={2.4}>
      <path d="M14.5 4.75 7.25 12l7.25 7.25" />
    </S>
  ),
  person: () => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="8.1" r="4.1" />
      <path d="M4.4 19.3c1.25-3.5 4.2-5.3 7.6-5.3s6.35 1.8 7.6 5.3c.2.55-.2 1.1-.8 1.1H5.2c-.6 0-1-.55-.8-1.1z" />
    </svg>
  ),
  check: () => (
    <S size={24} strokeWidth={3}>
      <path d="M4.3 11.8 9.3 16.8 18.8 5.8" />
    </S>
  ),
  checkSmall: () => (
    <S size={16} strokeWidth={3}>
      <path d="M5.3 11.6 9.5 15.6 17.3 6.6" />
    </S>
  ),
  search: () => (
    <S size={17} strokeWidth={2.2}>
      <circle cx="10.75" cy="10.75" r="6.25" />
      <path d="m15.5 15.5 4.25 4.25" />
    </S>
  ),
  clock: () => (
    <S size={15} strokeWidth={2}>
      <circle cx="12" cy="12" r="8.75" />
      <path d="M12 7.25V12l3.1 1.9" />
    </S>
  ),
  chevUp: () => (
    <S size={15} strokeWidth={2.6}>
      <path d="M6.5 14.5 12 9l5.5 5.5" />
    </S>
  ),
  chevRight: ({ size = 14 }: { size?: number } = {}) => (
    <S size={size} strokeWidth={2.6}>
      <path d="m9.5 6 6 6-6 6" />
    </S>
  ),
  chevs: () => (
    <S size={14} strokeWidth={2.4}>
      <path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4" />
    </S>
  ),
  xmark: () => (
    <S size={17} strokeWidth={2.4}>
      <path d="M7 7l10 10M17 7 7 17" />
    </S>
  ),
  lock: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 10V8a5 5 0 0 1 10 0v2h.5A2.5 2.5 0 0 1 20 12.5v7A2.5 2.5 0 0 1 17.5 22h-11A2.5 2.5 0 0 1 4 19.5v-7A2.5 2.5 0 0 1 6.5 10H7zm2.6 0h4.8V8a2.4 2.4 0 0 0-4.8 0v2z" />
    </svg>
  ),
  steckbrief: () => (
    <S size={22} strokeWidth={1.8}>
      <rect x="2.75" y="4.75" width="18.5" height="14.5" rx="3.2" />
      <circle cx="8.6" cy="10.4" r="2.1" />
      <path d="M5.6 15.9c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14.25 10h4.25M14.25 13.75h2.75" />
    </S>
  ),
  gear: () => (
    <S size={21} strokeWidth={1.8}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    </S>
  ),
  logout: () => (
    <S size={21} strokeWidth={1.9}>
      <path d="M13.5 4.75H7.25a2 2 0 0 0-2 2v10.5a2 2 0 0 0 2 2h6.25" />
      <path d="M10.75 12h9.5M17 8.5l3.5 3.5-3.5 3.5" />
    </S>
  ),
  photo: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M5 4h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zm3.5 4.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM4.5 17.5h15l-4.4-5.5a1 1 0 0 0-1.56 0l-3.1 3.85-1.58-1.9a1 1 0 0 0-1.54 0L4.5 17.5z" />
    </svg>
  ),
  quote: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M4.5 5h4.2A2.3 2.3 0 0 1 11 7.3v5.2c0 4.2-2.2 6.8-6.4 7.5a.8.8 0 0 1-.92-.8v-1.7c0-.4.28-.74.67-.84 1.85-.46 2.85-1.56 3.05-3.46H5.2A2.2 2.2 0 0 1 3 11V7.2A2.2 2.2 0 0 1 4.5 5zm10.5 0h4.2A2.3 2.3 0 0 1 21.5 7.3v5.2c0 4.2-2.2 6.8-6.4 7.5a.8.8 0 0 1-.92-.8v-1.7c0-.4.28-.74.67-.84 1.85-.46 2.85-1.56 3.05-3.46h-2.2A2.2 2.2 0 0 1 13.5 11V7.2A2.2 2.2 0 0 1 15 5z" />
    </svg>
  ),
  sparkle: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.4c.42 0 .79.26.93.66l1.95 5.66 5.66 1.95a.98.98 0 0 1 0 1.86l-5.66 1.95-1.95 5.66a.98.98 0 0 1-1.86 0l-1.95-5.66-5.66-1.95a.98.98 0 0 1 0-1.86l5.66-1.95 1.95-5.66c.14-.4.51-.66.93-.66z" />
    </svg>
  ),
  bulb: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5a6.8 6.8 0 0 0-4.1 12.22c.68.52 1.1 1.32 1.1 2.18v.35A1.25 1.25 0 0 0 10.25 18.5h3.5A1.25 1.25 0 0 0 15 17.25v-.35c0-.86.42-1.66 1.1-2.18A6.8 6.8 0 0 0 12 2.5zM9.6 20a.9.9 0 0 0 0 1.8h4.8a.9.9 0 1 0 0-1.8H9.6z" />
    </svg>
  ),
  plus: () => (
    <S size={18} strokeWidth={2.6}>
      <path d="M12 5.25v13.5M5.25 12h13.5" />
    </S>
  ),
  ticket: () => (
    <S size={21} strokeWidth={1.8}>
      <path d="M7.25 3.75h6.9l4.6 4.6v10.9a1.75 1.75 0 0 1-1.75 1.75H7.25A1.75 1.75 0 0 1 5.5 19.25V5.5a1.75 1.75 0 0 1 1.75-1.75z" />
      <path d="M14 4v4.5h4.5M8.75 12.75h6.5M8.75 16.25h4.25" />
    </S>
  ),
  poll: () => (
    <S size={21} strokeWidth={2.4}>
      <path d="M6.5 19.25v-6M12 19.25V4.75M17.5 19.25v-9.5" />
    </S>
  ),
  folder: () => (
    <S size={21} strokeWidth={1.8}>
      <path d="M3.75 7.25c0-.97.78-1.75 1.75-1.75h3.9l2.1 2.1h7a1.75 1.75 0 0 1 1.75 1.75v8.4a1.75 1.75 0 0 1-1.75 1.75h-13a1.75 1.75 0 0 1-1.75-1.75z" />
    </S>
  ),
  // The logo (Notan Crescent): an alarm clock with three ring dashes left in its face. One ink, the text colour.
  mark: () => (
    <svg className="brand-mark" viewBox="7.57 11.38 88.20 89.92" fill="currentColor" aria-hidden="true">
      <path d="M 68.3 24.7 A 38 38 0 1 1 13.01 49.32 Q 13.47 47.53 15.25 48.04 L 18.85 49.07 Q 20.63 49.58 20.29 51.4 A 27.4 27.4 0 1 0 63.95 33.56 Q 62.44 32.5 63.25 30.83 L 65.85 25.51 Q 66.66 23.85 68.3 24.7 Z" />
      <path d="M 18.79 36.32 A 38 38 0 0 1 21.41 32.96 Q 22.67 31.6 24 32.89 L 26.31 35.13 Q 27.65 36.41 26.41 37.79 A 27.4 27.4 0 0 0 24.72 40.02 Q 23.74 41.59 22.17 40.61 L 19.34 38.84 Q 17.77 37.86 18.79 36.32 Z" />
      <path d="M 32.62 24.21 A 38 38 0 0 1 36.51 22.47 Q 38.26 21.86 38.83 23.62 L 39.96 27.11 Q 40.54 28.87 38.76 29.4 A 27.4 27.4 0 0 0 36.19 30.4 Q 34.53 31.21 33.61 29.61 L 31.93 26.69 Q 31 25.09 32.62 24.21 Z" />
      <path d="M 50.52 20 A 38 38 0 0 1 54.77 20.3 Q 56.6 20.58 56.28 22.4 L 55.42 27.28 Q 55.1 29.1 53.3 28.64 A 27.4 27.4 0 0 0 50.8 28.21 Q 48.95 28.04 48.89 26.2 L 48.74 21.87 Q 48.67 20.02 50.52 20 Z" />
      <path d="M 11.81 33.65 L 32.65 16.16 Q 34.34 14.75 32.71 12.81 C 30.18 10.79 23.1 12.17 16.32 17.86 C 9.54 23.55 6.95 30.29 8.5 33.12 Q 10.13 35.06 11.81 33.65 Z" />
      <path d="M 69.36 16.64 L 90.66 37.21 Q 92.24 38.73 94 36.91 C 96.9 32.93 94.78 25.34 87.93 18.72 C 81.08 12.11 73.42 10.26 69.54 13.3 Q 67.78 15.12 69.36 16.64 Z" />
      <path d="M 24.72 80.64 L 33.11 87.43 L 21.16 99.39 Q 19.74 100.8 17.74 100.8 L 12.94 100.8 Q 10.94 100.8 12.07 99.15 Z" />
      <path d="M 65.95 88.19 L 76.21 79.88 L 89.14 99.14 Q 90.26 100.8 88.26 100.8 L 81.06 100.8 Q 79.06 100.8 77.62 99.41 Z" />
      <path d="M 50.94 54.73 L 36.7 51.79 A 2.3 2.3 0 0 0 35.43 56.21 L 49.06 61.27 A 3.4 3.4 0 0 0 50.94 54.73 Z" />
      <path d="M 53.06 59.49 L 60.74 40.32 A 1.9 1.9 0 0 0 57.32 38.65 L 46.94 56.51 A 3.4 3.4 0 0 0 53.06 59.49 Z" />
    </svg>
  ),
};
