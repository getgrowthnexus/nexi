/**
 * On/off switches for the automatic agents, stored in settings ("agentSwitches"). An absent entry means
 * on. An entry with an end time turns itself back on when the time passes; `until: null` stays off until
 * the owner turns it on. "all" pauses every agent at once (Nexi's chat with the owner keeps working).
 *
 *   zen   - client chats: messages are still received and saved, but not read or analyzed
 *   dona  - client replies: no reply drafts and no approval cards
 *   alice - coding: queued coding tasks wait
 *   brief - the automatic 08:00 brief
 */
export const SWITCH_IDS = ["zen", "dona", "alice", "brief"] as const;
export type SwitchId = (typeof SWITCH_IDS)[number];
export type SwitchTarget = SwitchId | "all";
export type SwitchState = { until: string | null };
export type AgentSwitches = Partial<Record<SwitchTarget, SwitchState>>;

/** Longest pause the owner can choose with an end time: 30 days. */
export const MAX_PAUSE_MINUTES = 30 * 24 * 60;

export const SWITCH_LABELS: Record<SwitchId, { name: string; what: string }> = {
  zen: { name: "Zen", what: "Reads client chats" },
  dona: { name: "Dona", what: "Drafts client replies" },
  alice: { name: "Alice", what: "Codes on your PC" },
  brief: { name: "Daily brief", what: "08:00 summary and alert" },
};

const TARGETS: readonly string[] = [...SWITCH_IDS, "all"];

/** Settings come back from jsonb as anything: keep only well-formed entries. */
export function readSwitches(raw: unknown): AgentSwitches {
  const out: AgentSwitches = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!TARGETS.includes(k) || !v || typeof v !== "object") continue;
    const until = (v as { until?: unknown }).until;
    if (until === null || (typeof until === "string" && !Number.isNaN(Date.parse(until)))) out[k as SwitchTarget] = { until };
  }
  return out;
}

function active(s: SwitchState | undefined, now: Date): boolean {
  return !!s && (s.until === null || Date.parse(s.until) > now.getTime());
}

/** True while this agent must not work: its own switch or "all" is off and has not run out. */
export function isOff(switches: AgentSwitches, id: SwitchId, now: Date): boolean {
  return active(switches[id], now) || active(switches.all, now);
}

/** When this agent comes back on: an ISO time, "forever" (until turned on), or null when it is on. */
export function offUntil(switches: AgentSwitches, id: SwitchId | "all", now: Date): string | "forever" | null {
  const ends = [switches[id], id === "all" ? undefined : switches.all].filter((s) => active(s, now)) as SwitchState[];
  if (!ends.length) return null;
  if (ends.some((s) => s.until === null)) return "forever";
  return ends.map((s) => s.until!).sort().at(-1)!;
}

/**
 * The switches after the owner flips one. Turning "all" on clears every switch. Turning one agent on
 * removes only its own entry, so it stays off while "all" is still running.
 */
export function applySwitch(
  switches: AgentSwitches,
  target: SwitchTarget,
  change: { off: true; minutes: number | null } | { off: false },
  now: Date,
): AgentSwitches {
  if (!change.off) {
    if (target === "all") return {};
    const { [target]: _removed, ...rest } = switches;
    return rest;
  }
  const { minutes } = change;
  if (minutes !== null && (!Number.isInteger(minutes) || minutes <= 0 || minutes > MAX_PAUSE_MINUTES)) {
    throw new Error("A pause must be between 1 minute and 30 days");
  }
  const until = minutes === null ? null : new Date(now.getTime() + minutes * 60_000).toISOString();
  return { ...switches, [target]: { until } };
}
