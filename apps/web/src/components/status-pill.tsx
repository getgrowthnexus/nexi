/** The portal's StatusBadge: a pill with a 6px dot, 12px semibold, tinted in its tone. */
const TONE = {
  ok: "bg-ok-tint text-ok",
  warn: "bg-warn-tint text-warn",
  bad: "bg-rust-deep/10 text-rust-deep",
  quiet: "bg-sand text-ink-soft",
} as const;
export type PillTone = keyof typeof TONE;

export function StatusPill({ tone, children, testId }: { tone: PillTone; children: React.ReactNode; testId?: string }) {
  return (
    <span data-testid={testId} className={`inline-flex items-center gap-[6px] whitespace-nowrap rounded-full py-[3px] pl-2 pr-[10px] text-[12px] font-semibold ${TONE[tone]}`}>
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}
