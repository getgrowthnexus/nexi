import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { auditLog, codingEvents, codingTasks, getDb } from "@nexi/db";
import { getSession } from "@/lib/session";

/**
 * Owner retries a task that stopped (failed or cancelled): the same task goes back in the queue, so
 * its steps stay as history and the PC reuses its branch. The owner's click is the OK, also for big tasks.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/coding/[id]/retry">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const db = getDb();
  const rows = await db
    .update(codingTasks)
    .set({ status: "queued", lastError: null, result: null, endedAt: null, notBefore: null, attempts: 0, cancelRequestedAt: null, cancelSentAt: null })
    .where(and(eq(codingTasks.id, id), inArray(codingTasks.status, ["failed", "cancelled"])))
    .returning({ id: codingTasks.id });
  if (!rows.length) return NextResponse.json({ error: "not_retryable" }, { status: 409 });
  await db.insert(codingEvents).values({ taskId: id, agent: "bridge", text: "Retried by you" });
  await db.insert(auditLog).values({ actor: "owner", action: "coding.retry", target: String(id) });
  return NextResponse.json({ ok: true });
}
