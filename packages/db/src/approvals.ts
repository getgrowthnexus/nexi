import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { UNDO_MS } from "@nexi/shared";
import type { Db } from "./client";
import { approvals } from "./schema/approvals";
import { auditLog } from "./schema/agents";
import { codingTasks } from "./schema/coding";

export type ApprovalDecision = { decision: "approve" | "reject"; editedText?: string };

/**
 * Records the owner's decision. Only a pending approval can be decided, so a double click
 * or a second device gets "conflict" and nothing runs twice.
 */
export async function decideApproval(db: Db, id: number, d: ApprovalDecision): Promise<"ok" | "conflict" | "not_found"> {
  const edited = d.decision === "approve" && d.editedText?.trim() ? d.editedText.trim() : undefined;
  const rows = await db
    .update(approvals)
    .set({
      status: d.decision === "approve" ? "approved" : "rejected",
      decidedAt: new Date(),
      ...(edited
        ? { preview: edited, payload: sql`${approvals.payload} || jsonb_build_object('text', ${edited}::text)` }
        : {}),
    })
    .where(and(eq(approvals.id, id), eq(approvals.status, "pending")))
    .returning({ id: approvals.id, kind: approvals.kind, payload: approvals.payload });
  if (rows.length === 1) {
    // Rejecting a big coding task's Start card cancels the task.
    if (d.decision === "reject" && rows[0]!.kind === "coding_start") {
      const taskId = Number((rows[0]!.payload as { taskId?: unknown }).taskId);
      await db.update(codingTasks).set({ status: "cancelled", endedAt: new Date() }).where(and(eq(codingTasks.id, taskId), eq(codingTasks.status, "waiting_start")));
    }
    await db.insert(auditLog).values({
      actor: "owner",
      action: `approval.${d.decision === "approve" ? "approved" : "rejected"}`,
      target: String(id),
      details: { edited: Boolean(edited) },
    });
    return "ok";
  }
  const [exists] = await db.select({ id: approvals.id }).from(approvals).where(eq(approvals.id, id));
  return exists ? "conflict" : "not_found";
}

/** Owner presses Retry on a failed approval: it becomes approved again with a new decision time. */
export async function retryApproval(db: Db, id: number): Promise<"ok" | "conflict" | "not_found"> {
  const rows = await db
    .update(approvals)
    .set({ status: "approved", executedAt: null, lastError: null, decidedAt: new Date() })
    .where(and(eq(approvals.id, id), eq(approvals.status, "failed")))
    .returning({ id: approvals.id });
  if (rows.length === 1) {
    await db.insert(auditLog).values({ actor: "owner", action: "approval.retried", target: String(id), details: {} });
    return "ok";
  }
  const [exists] = await db.select({ id: approvals.id }).from(approvals).where(eq(approvals.id, id));
  return exists ? "conflict" : "not_found";
}

/**
 * Undo: takes an approval back to pending while it is still inside the Undo window and the
 * orchestrator has not claimed it. "too_late" once it ran, started, or the window passed.
 */
export async function undoApproval(db: Db, id: number, now = new Date()): Promise<"ok" | "too_late" | "not_found"> {
  const rows = await db
    .update(approvals)
    .set({ status: "pending", decidedAt: null })
    .where(and(eq(approvals.id, id), eq(approvals.status, "approved"), isNull(approvals.executedAt), gt(approvals.decidedAt, new Date(now.getTime() - UNDO_MS))))
    .returning({ id: approvals.id });
  if (rows.length === 1) {
    await db.insert(auditLog).values({ actor: "owner", action: "approval.undone", target: String(id), details: {} });
    return "ok";
  }
  const [exists] = await db.select({ id: approvals.id }).from(approvals).where(eq(approvals.id, id));
  return exists ? "too_late" : "not_found";
}
