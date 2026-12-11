/** The Growth Nexus arch "n" (portal BrandMark). Pillars follow the text colour; the keystone is terracotta. */
export function NexiMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className}>
      <path fill="currentColor" d="M14,82 V46 A36,32 0 0 1 39.6,15.37 L42.9,32.37 A17,15 0 0 0 33,46 V82 A4,4 0 0 1 29,86 H18 A4,4 0 0 1 14,82 Z" />
      <path fill="currentColor" d="M86,82 V46 A36,32 0 0 0 60.4,15.37 L57.1,32.37 A17,15 0 0 1 67,46 V82 A4,4 0 0 0 71,86 H82 A4,4 0 0 0 86,82 Z" />
      <path fill="var(--rust-fill)" d="M42,14.8 A36,32 0 0 1 58,14.8 L55,31.67 A17,15 0 0 0 45,31.67 Z" />
    </svg>
  );
}

/**
 * The Growth Nexus wordmark with Nexi as its area, the way the portal shows "growth nexus [Admin]": Nexi is a
 * room of the portal, not a separate product. `compact` keeps only the mark and the area (phones).
 */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <NexiMark size={compact ? 24 : 28} />
      {!compact && <span className="whitespace-nowrap text-[19px] font-bold leading-none tracking-[-0.03em] text-ink">growth nexus</span>}
      <AreaPill>Nexi</AreaPill>
    </span>
  );
}

/** The terracotta area pill beside the wordmark (portal: .gn-app-area). */
export function AreaPill({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-rust px-[9px] py-[3px] text-[11.5px] font-semibold leading-[1.3] text-on-rust">{children}</span>;
}

/** Section label: small and muted, above its card. In Settings it becomes the left column of a row. */
export function SectionTitle({ id, children, aside, hint }: { id?: string; children: React.ReactNode; aside?: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-[14px] font-semibold text-ink">
          {children}
        </h2>
        {hint && <p className="mt-1 max-w-[30ch] text-[12px] leading-5 text-ink-soft">{hint}</p>}
      </div>
      {aside}
    </div>
  );
}
