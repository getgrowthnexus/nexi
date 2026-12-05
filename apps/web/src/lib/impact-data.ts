import "server-only";
import { auditLog, getDb } from "@nexi/db";
import { and, count, gt, inArray } from "drizzle-orm";
import { IMPACT_ACTIONS, impactFrom, type Impact } from "./impact";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The team's work in the last 7 days, from the audit log. */
export async function weekImpact(now = new Date()): Promise<Impact> {
  const rows = await getDb()
    .select({ action: auditLog.action, n: count() })
    .from(auditLog)
    .where(and(inArray(auditLog.action, Object.keys(IMPACT_ACTIONS)), gt(auditLog.at, new Date(now.getTime() - WEEK_MS))))
    .groupBy(auditLog.action);
  return impactFrom(Object.fromEntries(rows.map((r) => [r.action, Number(r.n)])));
}
