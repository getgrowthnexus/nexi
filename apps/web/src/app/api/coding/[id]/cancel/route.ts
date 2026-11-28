import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { approvals, auditLog, codingTasks, getDb } from "@nexi/db";
import { getSession } from "@/lib/session";

/**
 * Owner cancels a coding task. Waiting tasks are cancelled here; a running one gets a cancel request
 * that the orchestrator passes to the PC (the web never talks to the bridge).
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/coding/[id]/cancel">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const db = getDb();
  const now = new Date();
  const waiting = await db
    .update(codingTasks)
    .set({ status: "cancelled", endedAt: now, result: "Cancelled by you." })
    .where(and(eq(codingTasks.id, id), inArray(codingTasks.status, ["queued", "waiting_start"])))
    .returning({ id: codingTasks.id });
  if (waiting.length) {
    // A big task's Start card goes away with it.
    const cards = await db.select({ id: approvals.id, payload: approvals.payload }).from(approvals).where(and(eq(approvals.kind, "coding_start"), eq(approvals.status, "pending")));
    for (const c of cards) if (Number((c.payload as { taskId?: unknown }).taskId) === id) await db.update(approvals).set({ status: "rejected", decidedAt: now }).where(eq(approvals.id, c.id));
  } else {
    const running = await db
      .update(codingTasks)
      .set({ cancelRequestedAt: now })
      .where(and(eq(codingTasks.id, id), eq(codingTasks.status, "running")))
      .returning({ id: codingTasks.id });
    if (!running.length) return NextResponse.json({ error: "not_cancellable" }, { status: 409 });
  }
  await db.insert(auditLog).values({ actor: "owner", action: "coding.cancel", target: String(id) });
  return NextResponse.json({ ok: true });
}
