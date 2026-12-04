import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./client";
import { auditLog } from "./schema/agents";
import { approvals } from "./schema/approvals";
import { clients } from "./schema/crm";

/** Longest snooze the owner can choose: 30 days. */
export const MAX_SNOOZE_MINUTES = 30 * 24 * 60;

/** True while no reply drafts may be made for this client. A snooze ends by itself when its time passes. */
export function automationPaused(c: { monitorOnly: boolean; snoozedUntil: Date | null }, now: Date): boolean {
  return c.monitorOnly || (c.snoozedUntil !== null && c.snoozedUntil.getTime() > now.getTime());
}

export async function setMonitorOnly(db: Db, clientId: number, on: boolean): Promise<"ok" | "not_found"> {
  const rows = await db.update(clients).set({ monitorOnly: on }).where(eq(clients.id, clientId)).returning({ id: clients.id });
  if (!rows.length) return "not_found";
  await db.insert(auditLog).values({ actor: "owner", action: on ? "client.monitor_only_on" : "client.monitor_only_off", target: String(clientId) });
  return "ok";
}

/** Snoozes one client for the chosen number of minutes, or ends the snooze when minutes is null. */
export async function setSnooze(db: Db, clientId: number, minutes: number | null, now = new Date()): Promise<"ok" | "not_found" | "bad_duration"> {
  if (minutes !== null && (!Number.isInteger(minutes) || minutes <= 0 || minutes > MAX_SNOOZE_MINUTES)) return "bad_duration";
  const until = minutes === null ? null : new Date(now.getTime() + minutes * 60_000);
  const rows = await db.update(clients).set({ snoozedUntil: until }).where(eq(clients.id, clientId)).returning({ id: clients.id });
  if (!rows.length) return "not_found";
  await db.insert(auditLog).values({
    actor: "owner",
    action: until ? "client.snoozed" : "client.snooze_ended",
    target: String(clientId),
    details: until ? { until: until.toISOString() } : {},
  });
  return "ok";
}

/**
 * Rejects only this client's pending approvals (cards whose payload names the client).
 * Rows are kept (status "rejected"), nothing is sent to the client and nothing is executed.
 */
export async function rejectPendingApprovalsForClient(db: Db, clientId: number): Promise<{ rejected: number }> {
  const rows = await db
    .update(approvals)
    .set({ status: "rejected", decidedAt: new Date() })
    .where(and(eq(approvals.status, "pending"), sql`${approvals.payload}->>'clientId' = ${String(clientId)}`))
    .returning({ id: approvals.id });
  if (rows.length) {
    await db.insert(auditLog).values({
      actor: "owner",
      action: "client.approvals_rejected",
      target: String(clientId),
      details: { count: rows.length, ids: rows.map((r) => r.id) },
    });
  }
  return { rejected: rows.length };
}
