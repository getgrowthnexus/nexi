import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { approvals, auditLog, getDb, invoices } from "@nexi/db";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/session";
import { money } from "@/lib/crm-data";

const Body = z.object({ status: z.enum(["sent", "paid"]) });

/** Requests an invoice status change. It only takes effect after the owner approves the card. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/invoices/[id]">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const invoiceId = Number((await ctx.params).id);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(invoiceId) || !parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const db = getDb();
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
  if (!inv) return NextResponse.json({ error: "not found" }, { status: 404 });

  const kind = parsed.data.status === "paid" ? "payment" : "invoice";
  const label = parsed.data.status === "paid" ? "Mark invoice paid" : "Mark invoice sent";
  const [a] = await db
    .insert(approvals)
    .values({
      kind,
      payload: { invoiceId, status: parsed.data.status, clientId: inv.clientId },
      preview: `${label}: ${money(inv.amount, inv.currency)}`,
      reason: "Requested from the client page",
    })
    .returning({ id: approvals.id });
  await db.insert(auditLog).values({ actor: "owner", action: "approval.created", target: String(a!.id), details: { kind, invoiceId } });
  return NextResponse.json({ approvalId: a!.id });
}
