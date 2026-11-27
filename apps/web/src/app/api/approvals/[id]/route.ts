import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { decideApproval, getDb, retryApproval } from "@nexi/db";
import { getSession } from "@/lib/session";

const Body = z.object({
  decision: z.enum(["approve", "reject", "retry"]),
  editedText: z.string().max(4000).optional(),
});

export async function POST(req: NextRequest, ctx: RouteContext<"/api/approvals/[id]">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const approvalId = Number(id);
  if (!Number.isInteger(approvalId) || approvalId <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const result =
    parsed.data.decision === "retry"
      ? await retryApproval(getDb(), approvalId)
      : await decideApproval(getDb(), approvalId, { decision: parsed.data.decision, editedText: parsed.data.editedText });
  if (result === "not_found") return NextResponse.json({ error: "not found" }, { status: 404 });
  if (result === "conflict") return NextResponse.json({ error: "already decided" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
