/**
 * How each client is doing, from facts Nexi really has: messages waiting for the owner's own
 * answer, reply cards waiting for a decision, and when the client last wrote. (The owner's own
 * replies from the phone never reach Nexi, so "waiting on you" is never guessed from silence.)
 */
export type PulseInput = { needsYou: number; cards: number; lastInAt: Date | null; lastText: string | null };
export type Pulse = { tone: "bad" | "warn" | "calm" | "quiet"; label: string; detail: string | null; rank: number };

const DAY = 24 * 60 * 60 * 1000;
export const QUIET_DAYS = 14;

export function ago(then: Date, now: Date): string {
  const min = Math.max(0, Math.round((now.getTime() - then.getTime()) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}

const clip = (s: string, n = 70) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

export function clientPulse(p: PulseInput, now: Date): Pulse {
  const last = p.lastInAt ? `Last message ${ago(p.lastInAt, now)}${p.lastText ? `: “${clip(p.lastText)}”` : ""}` : null;
  const lastMs = p.lastInAt ? now.getTime() - p.lastInAt.getTime() : Infinity;
  if (p.needsYou > 0) return { tone: "bad", label: "Needs your reply", detail: last, rank: 0 };
  if (p.cards > 0) return { tone: "warn", label: `${p.cards} ${p.cards === 1 ? "card" : "cards"} waiting`, detail: last, rank: 1 };
  if (!p.lastInAt) return { tone: "quiet", label: "No messages yet", detail: null, rank: 3 };
  if (lastMs > QUIET_DAYS * DAY) return { tone: "quiet", label: `Quiet for ${Math.floor(lastMs / DAY)} days`, detail: last, rank: 3 };
  return { tone: "calm", label: "All good", detail: last, rank: 2 };
}
