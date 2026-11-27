/** A brief older than this is refreshed on the next visit even when nothing happened. */
const STALE_MS = 2 * 60 * 60 * 1000;

/** Opening Home only asks for a new brief when it would say something new (I7). */
export function shouldRefreshBrief(args: { latestAt: Date | null; newActivity: number; now: Date }): boolean {
  if (!args.latestAt) return true;
  if (args.newActivity > 0) return true;
  return args.now.getTime() - args.latestAt.getTime() >= STALE_MS;
}
