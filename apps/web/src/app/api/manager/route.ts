import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chatMessages, getDb } from "@nexi/db";
import { getSession } from "@/lib/session";

// Room for two attached text files (MAX_ATTACH_BYTES each) plus the message.
const Body = z.object({ text: z.string().trim().min(1).max(130_000) });

/** Saves the owner's message; the orchestrator answers it and the reply arrives over /api/events. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const [row] = await getDb().insert(chatMessages).values({ role: "owner", body: parsed.data.text }).returning();
  return NextResponse.json({ id: row!.id, role: row!.role, body: row!.body, createdAt: row!.createdAt.toISOString() });
}
