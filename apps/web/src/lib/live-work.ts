/** What each agent is doing this minute, in a few plain words, for the team panel. */
export type Working = Partial<Record<"nexi" | "zen" | "dona" | "alice" | "mahi", string>>;

/** A run marked "running" for longer than this died without closing its row; ignore it. */
export const STALE_RUN_MS = 10 * 60 * 1000;

type Run = { agent: string; startedAt: Date };
type Task = { summary: string; lastEvent: { agent: string; text: string } | null } | null;

const short = (s: string, n = 60) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

export function workingFrom(runs: Run[], task: Task, now: Date): Working {
  const out: Working = {};
  for (const r of runs) {
    if (now.getTime() - r.startedAt.getTime() > STALE_RUN_MS) continue;
    if (r.agent === "whatsapp-client") out.zen = "Reading a message";
    else if (r.agent === "reply-writer") out.dona = "Writing a reply";
    else if (r.agent === "manager") out.nexi = "Thinking";
    else if (r.agent === "youtube") out.mahi = "Writing for Studio";
  }
  if (task) {
    const ev = task.lastEvent;
    out.alice = ev && ev.agent === "iqra" ? `Iqra is checking “${short(task.summary, 40)}”` : ev && ev.agent === "alice" ? short(ev.text) : `On “${short(task.summary, 40)}”`;
  }
  return out;
}
