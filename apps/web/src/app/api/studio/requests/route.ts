import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, ytChannels, ytIdeas, ytRequests } from "@nexi/db";
import { and, eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/session";

const Body = z.union([
  z.object({ kind: z.literal("ideas"), channelId: z.number().int().positive(), note: z.string().trim().max(500).optional() }),
  z.object({ kind: z.literal("script"), ideaId: z.number().int().positive(), note: z.string().trim().max(500).optional() }),
]);

/** Asks Mahi for ideas or a script. The orchestrator picks up the pending row. One at a time per thing. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const db = getDb();
  const b = parsed.data;
  const note = b.note || null;

  if (b.kind === "ideas") {
    const [c] = await db.select({ id: ytChannels.id }).from(ytChannels).where(eq(ytChannels.id, b.channelId));
    if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
    const [busy] = await db.select({ id: ytRequests.id }).from(ytRequests).where(and(eq(ytRequests.channelId, c.id), eq(ytRequests.kind, "ideas"), eq(ytRequests.status, "pending")));
    if (busy) return NextResponse.json({ error: "Mahi is already on it." }, { status: 409 });
    const [r] = await db.insert(ytRequests).values({ channelId: c.id, kind: "ideas", note }).returning({ id: ytRequests.id });
    return NextResponse.json({ id: r!.id });
  }

  // Claim the idea first, so a double click starts one script only.
  const [idea] = await db
    .update(ytIdeas)
    .set({ status: "scripting", updatedAt: new Date() })
    .where(and(eq(ytIdeas.id, b.ideaId), inArray(ytIdeas.status, ["new", "failed", "scripted"])))
    .returning({ id: ytIdeas.id, channelId: ytIdeas.channelId });
  if (!idea) return NextResponse.json({ error: "Mahi is already writing it, or the idea is gone." }, { status: 409 });
  const [r] = await db.insert(ytRequests).values({ channelId: idea.channelId, kind: "script", ideaId: idea.id, note }).returning({ id: ytRequests.id });
  return NextResponse.json({ id: r!.id });
}
