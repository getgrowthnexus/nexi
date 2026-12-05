/**
 * "What the team did for you this week": counts from the audit log and a rough estimate of the
 * owner's time it saved. The minutes per action are deliberately modest and shown as an estimate.
 */
export type ImpactItem = { key: string; label: string; n: number };
/** Labels are [one, many]. */
export type Impact = { items: ImpactItem[]; total: number; minutesSaved: number };

/** Audit action → what it counts as, and minutes the owner would have spent doing it. */
export const IMPACT_ACTIONS: Record<string, { key: string; label: [string, string]; minutes: number }> = {
  "whatsapp.analyzed": { key: "read", label: ["message read", "messages read"], minutes: 2 },
  "whatsapp.reply_drafted": { key: "drafted", label: ["reply drafted", "replies drafted"], minutes: 4 },
  "whatsapp.sent": { key: "sent", label: ["reply sent", "replies sent"], minutes: 1 },
  "coding.done": { key: "coded", label: ["coding task done", "coding tasks done"], minutes: 45 },
};

export function impactFrom(counts: Record<string, number>): Impact {
  const byKey = new Map<string, ImpactItem>();
  let minutes = 0;
  for (const [action, n] of Object.entries(counts)) {
    const a = IMPACT_ACTIONS[action];
    if (!a || !n) continue;
    minutes += a.minutes * n;
    const item = byKey.get(a.key) ?? { key: a.key, label: "", n: 0 };
    item.n += n;
    item.label = item.n === 1 ? a.label[0] : a.label[1];
    byKey.set(a.key, item);
  }
  const order = Object.values(IMPACT_ACTIONS).map((a) => a.key);
  const items = [...byKey.values()].sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key));
  return { items, total: items.reduce((s, i) => s + i.n, 0), minutesSaved: minutes };
}

/** 95 → "1.5 h", 40 → "40 min", 0 → "0 min". Rounded to half hours above an hour. */
export function savedText(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.round((minutes / 60) * 2) / 2;
  return `${h % 1 === 0 ? h.toFixed(0) : h.toFixed(1)} h`;
}
