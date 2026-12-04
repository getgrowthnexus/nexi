"use client";
import { Gauge } from "lucide-react";
import type { UsageView } from "@/lib/usage-data";
import { stamp, useTimezone } from "./timezone";

const NAMES = { general: "Main login", coding: "Coding login" } as const;

/** Claude runs per login in the last 5 hours (Pro limits count in 5-hour windows) and this month's voice. */
export function UsageMeter({ usage }: { usage: UsageView }) {
  const tz = useTimezone();
  const pct = usage.voice.cap > 0 ? Math.min(100, Math.round((usage.voice.used / usage.voice.cap) * 100)) : 0;
  return (
    <section aria-labelledby="usage-heading" data-testid="usage-meter" className="rounded-band border border-line bg-paper p-3 shadow-soft">
      <h2 id="usage-heading" className="mb-2 flex items-center gap-2 px-1 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">
        <Gauge size={14} aria-hidden="true" /> Usage
      </h2>
      <ul className="space-y-1 px-1 text-[12px]">
        {usage.accounts.map((a) => (
          <li key={a.account} className="flex items-center justify-between gap-2">
            <span className="text-ink-soft">{NAMES[a.account]}</span>
            {a.restingUntil ? (
              <span className="font-semibold text-warn">Limit hit, back {stamp(a.restingUntil, tz)}</span>
            ) : (
              <span className="font-semibold">{a.runs} runs in 5 h</span>
            )}
          </li>
        ))}
        <li>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-soft">Voice this month</span>
            <span className={`font-semibold tabular-nums ${pct >= 90 ? "text-rust-deep" : ""}`}>
              {usage.voice.used.toLocaleString("en-US")} / {usage.voice.cap.toLocaleString("en-US")}
            </span>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-sand" role="progressbar" aria-label="Voice characters used" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full ${pct >= 90 ? "bg-rust" : "bg-ok"}`} style={{ width: `${pct}%` }} />
          </div>
        </li>
      </ul>
    </section>
  );
}
