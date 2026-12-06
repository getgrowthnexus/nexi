"use client";
import { useEffect, useState } from "react";
import { LoaderCircle, Newspaper, Pause, Play, Users } from "lucide-react";
import { offUntil, type AgentId, type AgentSwitches, type SwitchId, type SwitchTarget } from "@nexi/shared";
import type { LiveStatus } from "@/lib/home-data";
import type { UsageView } from "@/lib/usage-data";
import { UsageMeter } from "./usage-meter";
import { AgentAvatar } from "./agent-avatar";
import { stamp, useTimezone } from "./timezone";

/** How long a pause lasts; null = until the owner turns it on. */
const DURATIONS: { label: string; minutes: number | null }[] = [
  { label: "1 hour", minutes: 60 },
  { label: "24 hours", minutes: 24 * 60 },
  { label: "48 hours", minutes: 48 * 60 },
  { label: "7 days", minutes: 7 * 24 * 60 },
  { label: "Until I turn it on", minutes: null },
];

type Row = { key: string; name: string; role: string; avatar?: AgentId; switchId?: SwitchId };
const ROWS: Row[] = [
  { key: "zen", name: "Zen", role: "Reads client chats", avatar: "whatsapp-client", switchId: "zen" },
  { key: "dona", name: "Dona", role: "Drafts client replies", avatar: "reply-writer", switchId: "dona" },
  { key: "alice", name: "Alice", role: "Codes on your PC", avatar: "coding", switchId: "alice" },
  { key: "mahi", name: "Mahi", role: "Ideas and scripts in Studio", avatar: "youtube" },
  { key: "brief", name: "Daily brief", role: "08:00 summary", switchId: "brief" },
];

/** Shared by the switches: saves a flip and hands back the saved switches. */
export async function flipSwitch(target: SwitchTarget, change: { off: true; minutes: number | null } | { off: false }): Promise<AgentSwitches | null> {
  const res = await fetch("/api/agents/switch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ target, ...change }),
  });
  if (!res.ok) return null;
  return ((await res.json()) as { switches: AgentSwitches }).switches;
}

function untilText(until: string | "forever", tz: string) {
  return until === "forever" ? "Off" : `Off until ${stamp(until, tz)}`;
}

function DurationChips({ onPick, busy }: { onPick: (minutes: number | null) => void; busy: boolean }) {
  return (
    <div role="group" aria-label="Pause for" className="nexi-pop mt-1 flex flex-wrap gap-1 px-1 pb-1">
      {DURATIONS.map((d) => (
        <button
          key={d.label}
          type="button"
          disabled={busy}
          onClick={() => onPick(d.minutes)}
          className="rounded-full border border-line bg-cream px-3 py-1 text-[11px] font-semibold hover:border-ink-soft disabled:opacity-50"
        >
          {d.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The team with on/off switches. Turning an agent off asks for how long; it turns itself back on when
 * the time passes. "Pause all" stops Zen, Dona, Alice and the daily brief at once (Nexi's chat keeps working).
 */
export function TeamControls(props: { status: LiveStatus; switches: AgentSwitches; now: Date; onChange: (s: AgentSwitches) => void }) {
  const tz = useTimezone();
  const { status, switches, now } = props;
  const [asking, setAsking] = useState<SwitchTarget | null>(null);
  const [busy, setBusy] = useState<SwitchTarget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const allUntil = offUntil(switches, "all", now);

  async function flip(target: SwitchTarget, change: { off: true; minutes: number | null } | { off: false }) {
    setBusy(target);
    setError(null);
    const next = await flipSwitch(target, change);
    setBusy(null);
    setAsking(null);
    if (next) props.onChange(next);
    else setError("Could not save that. Try again.");
  }

  function stateOf(r: Row): { text: string; tone: "ok" | "busy" | "warn" | "off" } {
    if (r.switchId) {
      const until = offUntil(switches, r.switchId, now);
      if (until) return { text: untilText(until, tz), tone: "off" };
    }
    // Work in progress is the most useful thing to show (the PC check lags a few seconds).
    const doing = status.working?.[r.key as keyof typeof status.working];
    if (doing) return { text: doing, tone: "busy" };
    if (r.key === "mahi") {
      if (status.pausedUntil.coding) return { text: `Resting until ${stamp(status.pausedUntil.coding, tz)}`, tone: "warn" };
      return { text: "Ready", tone: "ok" };
    }
    if (status.pausedUntil.general && r.key !== "brief") return { text: `Resting until ${stamp(status.pausedUntil.general, tz)}`, tone: "warn" };
    if (r.key === "zen" && !status.bridgeOnline) return { text: "Waiting for your PC", tone: "warn" };
    if (r.key === "alice" && !status.bridgeOnline) return { text: "PC is offline", tone: "warn" };
    return { text: "Ready", tone: "ok" };
  }

  return (
    <section aria-labelledby="team-heading" className={`nexi-raised rounded-[24px] p-4 ${allUntil ? "ring-1 ring-rust-tint" : ""}`}>
      <div className="mb-3 flex items-center gap-2 px-1">
        <h2 id="team-heading" className="flex flex-1 items-center gap-2 text-[12px] font-medium text-ink-soft"><Users size={14} aria-hidden="true" />
          Your team
        </h2>
        {allUntil ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => flip("all", { off: false })}
            className="inline-flex items-center gap-1 rounded-md bg-rust px-3 py-1 text-[12px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
          >
            {busy === "all" ? <LoaderCircle size={13} aria-hidden="true" className="animate-spin" /> : <Play size={13} aria-hidden="true" />}
            Resume all
          </button>
        ) : (
          <button
            type="button"
            aria-expanded={asking === "all"}
            onClick={() => setAsking(asking === "all" ? null : "all")}
            className="inline-flex items-center gap-1 rounded-md bg-sand px-3 py-1 text-[12px] font-medium hover:bg-line"
          >
            <Pause size={13} aria-hidden="true" />
            Pause all
          </button>
        )}
      </div>
      {allUntil && (
        <p data-testid="paused-banner" className="mb-2 px-1 text-[12px] font-semibold text-rust-deep">
          {allUntil === "forever" ? "Everything is paused until you resume." : `Everything is paused until ${stamp(allUntil, tz)}.`} Nexi still answers you.
        </p>
      )}
      {asking === "all" && <DurationChips busy={busy !== null} onPick={(minutes) => flip("all", { off: true, minutes })} />}

      <ul className="space-y-2">
        {ROWS.map((r) => {
          const st = stateOf(r);
          const isOffNow = st.tone === "off";
          const ownOff = r.switchId ? !!switches[r.switchId] : false;
          return (
            <li key={r.key}>
              <div className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1">
                {r.avatar ? (
                  <span className={isOffNow ? "opacity-50 grayscale" : ""}>
                    <AgentAvatar id={r.avatar} size={28} ring={st.tone === "ok" || st.tone === "busy" ? "online" : "idle"} />
                  </span>
                ) : (
                  <span className={`grid h-7 w-7 place-items-center rounded-full bg-sand text-ink-soft ${isOffNow ? "opacity-50" : ""}`}>
                    <Newspaper size={14} aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0 flex-1" title={r.role}>
                  <p className="truncate text-[13px] font-semibold leading-tight">{r.name}</p>
                  <p
                    data-testid={`team-state-${r.key}`}
                    title={st.text}
                    className={`flex items-center gap-1 truncate text-[11px] font-semibold ${st.tone === "ok" ? "text-ink-soft" : st.tone === "busy" ? "text-ink" : st.tone === "warn" ? "text-warn" : "text-rust-deep"}`}
                  >
                    {st.tone === "busy" && <span aria-hidden="true" className="nexi-live-dot" />}
                    <span className="truncate">{st.text}</span>
                  </p>
                </div>
                {r.switchId && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!isOffNow}
                    aria-label={`${r.name} on or off`}
                    disabled={busy !== null || (!!allUntil && !ownOff)}
                    title={allUntil && !ownOff ? "Paused with everything. Use Resume all." : undefined}
                    onClick={() => {
                      const id = r.switchId!;
                      if (isOffNow) void flip(id, { off: false });
                      else setAsking(asking === id ? null : id);
                    }}
                    className={`relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50 ${isOffNow ? "bg-line" : "bg-rust"}`}
                  >
                    <span className={`absolute top-1 h-4 w-4 rounded-full transition-all ${isOffNow ? "left-1 bg-ink-soft" : "left-5 bg-on-rust"}`} />
                  </button>
                )}
              </div>
              {asking === r.switchId && r.switchId && <DurationChips busy={busy !== null} onPick={(minutes) => flip(r.switchId!, { off: true, minutes })} />}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex items-center gap-2 px-1 text-[11px] text-ink-soft">
        <span className="flex -space-x-2">
          <AgentAvatar id="manager" size={20} />
          <AgentAvatar id="guide" size={20} />
        </span>
        {status.working?.nexi ? (
          <span className="flex items-center gap-1 font-semibold text-ink">
            <span aria-hidden="true" className="nexi-live-dot" />
            Nexi is thinking…
          </span>
        ) : (
          "Nexi and Betsy are always on for you."
        )}
      </p>
      {error && (
        <p role="alert" className="mt-1 px-1 text-[12px] text-rust-deep">
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * Team switches with their own state, plus the usage meter: used in the sidebar and on phones.
 * `poll` (the sidebar) refreshes the live status every few seconds while the tab is visible;
 * Home's phone panel gets it from Home's own event stream instead.
 */
export function TeamPanel(props: { status: LiveStatus; switches: AgentSwitches; usage: UsageView; poll?: boolean }) {
  const [switches, setSwitches] = useState(props.switches);
  const [now, setNow] = useState(() => new Date());
  const [polled, setPolled] = useState<LiveStatus | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!props.poll) return;
    let stop = false;
    const load = async () => {
      if (document.hidden) return;
      const res = await fetch("/api/agents/live", { cache: "no-store" }).catch(() => null);
      if (!stop && res?.ok) setPolled((await res.json()) as LiveStatus);
    };
    const t = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [props.poll]);
  return (
    <div className="space-y-3">
      <TeamControls
        status={polled ?? props.status}
        switches={switches}
        now={now}
        onChange={(s) => {
          setSwitches(s);
          setNow(new Date());
        }}
      />
      <UsageMeter usage={props.usage} />
    </div>
  );
}
