import { NextResponse, type NextRequest } from "next/server";
import { clients, getDb, rejectPendingApprovalsForClient } from "@nexi/db";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/session";

/** Rejects this client's pending approvals only. Nothing is deleted and nothing is sent to the client. */
export async function POST(_req: NextRequest, ctx: RouteContext<"/api/clients/[id]/reject-approvals">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const db = getDb();
  const [c] = await db.select({ id: clients.id }).from(clients).where(eq(clients.id, id));
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ ok: true, ...(await rejectPendingApprovalsForClient(db, id)) });
}
