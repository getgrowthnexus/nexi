import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { approvals, auditLog, getDb } from "@nexi/db";
import { getSession } from "@/lib/session";

/** Up to a week; null wakes the card now. */
const Body = z.object({ minutes: z.number().int().min(1).max(7 * 24 * 60).nullable() });

/** "Later" on Home: hides a pending card until a time, then it comes back by itself. Nothing is sent. */
export async function POST(req: Request, ctx: RouteContext<"/api/approvals/[id]/snooze">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const until = parsed.data.minutes === null ? null : new Date(Date.now() + parsed.data.minutes * 60_000);
  const db = getDb();
  const rows = await db
    .update(approvals)
    .set({ snoozedUntil: until })
    .where(and(eq(approvals.id, id), eq(approvals.status, "pending")))
    .returning({ id: approvals.id });
  if (!rows.length) return NextResponse.json({ error: "not_pending" }, { status: 409 });
  await db.insert(auditLog).values({ actor: "owner", action: until ? "approval.snoozed" : "approval.woken", target: String(id), details: until ? { until: until.toISOString() } : {} });
  return NextResponse.json({ ok: true, snoozedUntil: until?.toISOString() ?? null });
}
