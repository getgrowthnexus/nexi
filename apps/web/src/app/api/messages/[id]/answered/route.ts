import { NextResponse } from "next/server";
import { and, eq, isNotNull } from "drizzle-orm";
import { auditLog, getDb, messages } from "@nexi/db";
import { getSession } from "@/lib/session";

/** The owner answered a message Nexi gave up on: take it off Home. */
export async function POST(
  _req: Request,
  ctx: RouteContext<"/api/messages/[id]/answered">,
) {
  const session = await getSession();
  if (!session?.twoFactorVerified)
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const messageId = Number(id);
  if (!Number.isInteger(messageId) || messageId <= 0)
    return NextResponse.json({ error: "bad id" }, { status: 400 });

  const db = getDb();
  const [row] = await db
    .update(messages)
    .set({ needsOwnerSince: null })
    .where(and(eq(messages.id, messageId), isNotNull(messages.needsOwnerSince)))
    .returning({ id: messages.id });
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  await db
    .insert(auditLog)
    .values({
      actor: "owner",
      action: "whatsapp.owner_answered",
      target: String(messageId),
    });
  return NextResponse.json({ ok: true });
}
