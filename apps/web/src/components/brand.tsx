/** The Growth Nexus arch "n", used as the Nexi mark. Pillars follow the text colour; the keystone is rust. */
export function NexiMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className}>
      <path fill="currentColor" d="M14,82 V46 A36,32 0 0 1 39.6,15.37 L42.9,32.37 A17,15 0 0 0 33,46 V82 A4,4 0 0 1 29,86 H18 A4,4 0 0 1 14,82 Z" />
      <path fill="currentColor" d="M86,82 V46 A36,32 0 0 0 60.4,15.37 L57.1,32.37 A17,15 0 0 1 67,46 V82 A4,4 0 0 0 71,86 H82 A4,4 0 0 0 86,82 Z" />
      <path fill="var(--rust)" d="M42,14.8 A36,32 0 0 1 58,14.8 L55,31.67 A17,15 0 0 0 45,31.67 Z" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <NexiMark size={28} />
      <span className="text-[19px] font-bold tracking-[-0.03em]">nexi</span>
    </span>
  );
}

/** Section heading with the short rust rule the agency site uses. */
export function SectionTitle({ id, children, aside }: { id?: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <span aria-hidden="true" className="mb-2 block h-[3px] w-6 rounded-full bg-rust" />
        <h2 id={id} className="text-[17px] font-bold tracking-[-0.02em]">
          {children}
        </h2>
      </div>
      {aside}
    </div>
  );
}
