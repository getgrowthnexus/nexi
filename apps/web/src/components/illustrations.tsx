/** Small calm illustrations for empty states. Colours follow the theme tokens. */

export function ChaiCup({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true" focusable="false">
      <ellipse cx="40" cy="68" rx="26" ry="5" fill="var(--sand)" />
      <path d="M20 38 h36 v8 a18 18 0 0 1 -36 0 z" fill="var(--paper)" stroke="var(--line)" strokeWidth="2" />
      <path d="M56 42 h4 a7 7 0 0 1 0 14 h-6" fill="none" stroke="var(--line)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M23 41 h30" stroke="var(--rust-tint)" strokeWidth="3" strokeLinecap="round" />
      <g stroke="var(--ink-soft)" strokeWidth="1.8" fill="none" strokeLinecap="round" opacity="0.55">
        <path d="M31 30 c-3 -4 3 -6 0 -11" />
        <path d="M39 31 c-3 -4 3 -7 0 -13" />
        <path d="M47 30 c-3 -4 3 -6 0 -11" />
      </g>
      <path d="M58 22 c6 -6 14 -2 14 -2 s-2 8 -10 8 c-2 0 -4 -2 -4 -6 z" fill="var(--ok)" opacity="0.55" />
    </svg>
  );
}

export function Sprout({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true" focusable="false">
      <ellipse cx="40" cy="68" rx="24" ry="5" fill="var(--sand)" />
      <path d="M28 52 h24 l-3 14 h-18 z" fill="var(--rust)" opacity="0.85" />
      <rect x="26" y="48" width="28" height="6" rx="2" fill="var(--rust-deep)" opacity="0.9" />
      <path d="M40 48 V30" stroke="var(--ok)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M40 36 c-10 0 -14 -8 -14 -12 c8 0 14 4 14 12 z" fill="var(--ok)" opacity="0.7" />
      <path d="M40 32 c8 -1 13 -8 13 -13 c-8 1 -13 6 -13 13 z" fill="var(--ok)" opacity="0.9" />
    </svg>
  );
}
