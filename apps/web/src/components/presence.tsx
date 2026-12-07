"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { offUntil, type AgentId, type AgentSwitches, type SwitchId } from "@nexi/shared";
import type { LiveStatus } from "@/lib/home-data";
import type { UsageView } from "@/lib/usage-data";
import { AgentAvatar, agentColor } from "./agent-avatar";
import { TeamControls } from "./team-controls";
import { UsageMeter } from "./usage-meter";

type Chip = { key: keyof NonNullable<LiveStatus["working"]> | "nexi"; name: string; avatar: AgentId; switchId?: SwitchId };
const CHIPS: Chip[] = [
  { key: "nexi", name: "Nexi", avatar: "manager" },
  { key: "zen", name: "Zen", avatar: "whatsapp-client", switchId: "zen" },
  { key: "dona", name: "Dona", avatar: "reply-writer", switchId: "dona" },
  { key: "alice", name: "Alice", avatar: "coding", switchId: "alice" },
  { key: "mahi", name: "Mahi", avatar: "youtube" },
];

/** Live status, refreshed every few seconds while the tab is visible. */
function useLive(initial: LiveStatus) {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (document.hidden) return;
      const res = await fetch("/api/agents/live", { cache: "no-store" }).catch(() => null);
      if (!stop && res?.ok) setStatus((await res.json()) as LiveStatus);
    };
    const t = setInterval(load, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);
  return status;
}

/**
 * The team on duty, in the top bar of every page: one chip per agent in her colour. A chip that is
 * working breathes and says what she is doing; a switched-off agent is dimmed. Clicking opens the team
 * sheet with the on/off switches and the usage meter.
 */
export function PresenceBar(props: { status: LiveStatus; switches: AgentSwitches; usage: UsageView }) {
  const status = useLive(props.status);
  const [switches, setSwitches] = useState(props.switches);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const btnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const allOff = offUntil(switches, "all", now);
  const working = CHIPS.map((c) => {
    const off = !!allOff || (c.switchId ? !!offUntil(switches, c.switchId, now) : false);
    const doing = c.key === "nexi" ? (status.working?.nexi ? "Thinking" : null) : (status.working?.[c.key] ?? null);
    return { ...c, off: off && c.key !== "nexi", doing: off ? null : doing };
  });
  const busy = working.filter((w) => w.doing);

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Team"
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 items-center gap-3 rounded-md pl-2 pr-3 ${open ? "bg-sand" : "hover:bg-sand"}`}
      >
        <span className="flex items-center gap-1">
          {working.map((w, i) => (
            <span
              key={w.key}
              title={`${w.name}${w.off ? ": off" : w.doing ? `: ${w.doing}` : ": ready"}`}
              className={`nexi-clock-in relative ${w.off ? "opacity-35 grayscale" : ""}`}
              style={{ "--i": i } as React.CSSProperties}
            >
              <AgentAvatar id={w.avatar} size={24} />
              {w.doing && (
                <span className="absolute -bottom-0.5 -right-0.5 grid h-3 w-3 place-items-center rounded-full bg-cream">
                  <span className="nexi-live-dot" style={{ "--dot": agentColor(w.avatar) } as React.CSSProperties} />
                </span>
              )}
            </span>
          ))}
        </span>
        <span className="hidden max-w-[260px] truncate text-[12px] text-ink-soft lg:inline">
          {allOff ? (
            <span className="font-medium text-rust-deep">Team paused</span>
          ) : busy.length ? (
            <>
              <span className="font-medium text-ink">{busy[0]!.name}</span> {busy[0]!.doing}
              {busy.length > 1 && ` +${busy.length - 1}`}
            </>
          ) : (
            "Team on duty"
          )}
        </span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" aria-hidden="true" onMouseDown={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Your team"
            className="nexi-pop absolute right-0 top-full z-40 mt-2 max-h-[calc(100dvh-80px)] w-[360px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-lg bg-paper p-2 shadow-pop"
          >
            <div className="flex items-center justify-between px-3 pb-1 pt-2">
              <p className="text-[13px] font-semibold">Your team</p>
              <button type="button" aria-label="Close team" onClick={() => setOpen(false)} className="grid h-7 w-7 place-items-center rounded-sm text-ink-soft hover:bg-sand hover:text-ink">
                <X size={15} aria-hidden="true" />
              </button>
            </div>
            <TeamControls
              status={status}
              switches={switches}
              now={now}
              flat
              onChange={(s) => {
                setSwitches(s);
                setNow(new Date());
              }}
            />
            <div className="mx-3 my-2 h-px bg-line" />
            <UsageMeter usage={props.usage} flat />
          </div>
        </>
      )}
    </div>
  );
}
