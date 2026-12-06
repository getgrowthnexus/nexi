import { NextResponse } from "next/server";
import { z } from "zod";
import { auditLog, getDb, ytChannels } from "@nexi/db";
import { getSession } from "@/lib/session";

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  niche: z.string().trim().min(3).max(300),
  audience: z.string().trim().max(300).optional(),
  style: z.string().trim().max(300).optional(),
  language: z.string().trim().min(2).max(40).default("English"),
});

/** Adds a channel to Studio. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const b = parsed.data;
  const [row] = await getDb()
    .insert(ytChannels)
    .values({ name: b.name, niche: b.niche, audience: b.audience || null, style: b.style || null, language: b.language })
    .onConflictDoNothing()
    .returning({ id: ytChannels.id });
  if (!row) return NextResponse.json({ error: "A channel with this name already exists." }, { status: 409 });
  await getDb().insert(auditLog).values({ actor: "owner", action: "youtube.channel_added", target: String(row.id), details: { name: b.name } });
  return NextResponse.json({ id: row.id });
}
