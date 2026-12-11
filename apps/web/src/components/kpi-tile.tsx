import type { LucideIcon } from "lucide-react";

/** The portal's KPI tones (growth-nexus components/dashboard/charts.tsx): terracotta, ochre, ink and sage. */
const TONE = { rust: "var(--rust-fill)", ochre: "var(--warn)", ink: "var(--ink)", sage: "var(--ok)" } as const;
export type KpiTone = keyof typeof TONE;

const mix = (c: string, pct: number) => `color-mix(in oklab, ${c} ${pct}%, var(--paper))`;

/**
 * One number at a glance, as the portal's KpiTile: a lightly tinted tile with a hairline in its tone, the label
 * top left, a round icon chip top right, the value large and tabular, a short note under it.
 */
export function KpiTile({ label, value, note, icon: Icon, tone = "rust", testId }: { label: string; value: string; note?: React.ReactNode; icon: LucideIcon; tone?: KpiTone; testId?: string }) {
  const c = TONE[tone];
  return (
    <div data-testid={testId} className="min-w-0 rounded-lg border p-4 sm:p-5" style={{ background: mix(c, 5), borderColor: mix(c, 20) }}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12.5px] font-semibold text-ink-soft">{label}</p>
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: mix(c, 13), color: c }}>
          <Icon size={17} />
        </span>
      </div>
      <p className="mt-2 text-[clamp(22px,2.2vw,28px)] font-bold leading-[1.15] tracking-[-0.03em] tabular-nums text-ink">{value}</p>
      {note && <p className="mt-[6px] truncate text-[12.5px] text-ink-soft">{note}</p>}
    </div>
  );
}
