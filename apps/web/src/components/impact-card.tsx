import { Clock3 } from "lucide-react";
import { savedText, type Impact } from "@/lib/impact";

/** "This week" on the Activity page: the time the team saved, then what it did. */
export function ImpactCard({ impact }: { impact: Impact }) {
  return (
    <section aria-labelledby="impact-heading" data-testid="impact-card" className="nexi-raised mb-10 rounded-band p-8">
      <h2 id="impact-heading" className="flex items-center gap-2 text-[12px] font-medium text-ink-soft">
        <Clock3 size={14} aria-hidden="true" />
        Last 7 days
      </h2>
      <p className="mt-4 text-[40px] font-extrabold leading-none tracking-[-0.05em] tabular-nums">~{savedText(impact.minutesSaved)}</p>
      <p className="mt-2 text-[13px] text-ink-soft">of your time saved (an estimate from what the team did)</p>
      {impact.items.length > 0 ? (
        <ul className="mt-6 flex flex-wrap gap-2">
          {impact.items.map((i) => (
            <li key={i.key} className="rounded-full bg-sand px-4 py-2 text-[12px]">
              <span className="font-bold tabular-nums">{i.n}</span> {i.label}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-6 text-[13px] text-ink-soft">Nothing yet this week. Turn the team on and it adds up here.</p>
      )}
    </section>
  );
}
