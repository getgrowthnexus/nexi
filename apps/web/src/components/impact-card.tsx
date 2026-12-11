import { Clock3 } from "lucide-react";
import { savedText, type Impact } from "@/lib/impact";

/** "This week" on the Activity page: the time the team saved, then what it did. */
export function ImpactCard({ impact }: { impact: Impact }) {
  return (
    <section aria-labelledby="impact-heading" data-testid="impact-card" className="rounded-lg bg-paper p-4 shadow-[0_0_0_1px_var(--line)]">
      <h2 id="impact-heading" className="flex items-center gap-2 text-[12px] font-medium text-ink-soft">
        <Clock3 size={14} aria-hidden="true" />
        Last 7 days
      </h2>
      <p className="nexi-display mt-3 text-[36px] leading-none tabular-nums">~{savedText(impact.minutesSaved)}</p>
      <p className="mt-2 text-[12px] leading-5 text-ink-soft">of your time saved (an estimate from what the team did)</p>
      {impact.items.length > 0 ? (
        <ul className="mt-4 space-y-1 border-t border-line pt-3">
          {impact.items.map((i) => (
            <li key={i.key} className="flex items-baseline gap-2 text-[12px]">
              <span className="w-8 text-right font-semibold tabular-nums">{i.n}</span> <span className="text-ink-soft">{i.label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[12px] text-ink-soft">Nothing yet this week. Turn the team on and it adds up here.</p>
      )}
    </section>
  );
}
