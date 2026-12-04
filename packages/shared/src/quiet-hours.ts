/**
 * Quiet hours (setting "quietHours"): whole hours in the owner's timezone, e.g. 23 to 8. Inside them
 * no WhatsApp alerts and no ordinary phone alerts go out; urgent alerts still reach the phone.
 */
export type QuietHours = { on: boolean; from: number; to: number };
export const DEFAULT_QUIET_HOURS: QuietHours = { on: false, from: 23, to: 8 };

const hour = (v: unknown, fallback: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23 ? (v as number) : fallback);

export function readQuietHours(raw: unknown): QuietHours {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_QUIET_HOURS };
  const r = raw as Record<string, unknown>;
  return { on: r.on === true, from: hour(r.from, DEFAULT_QUIET_HOURS.from), to: hour(r.to, DEFAULT_QUIET_HOURS.to) };
}

export function inQuietHours(q: QuietHours, now: Date, tz: string): boolean {
  if (!q.on || q.from === q.to) return false;
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
  return q.from < q.to ? h >= q.from && h < q.to : h >= q.from || h < q.to;
}
