import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, ytIdeas } from "@nexi/db";
import { and, eq, ne } from "drizzle-orm";
import { getSession } from "@/lib/session";

const Body = z.object({ action: z.literal("drop") });

/** Drops an idea the owner does not want (it leaves the list; Mahi still avoids repeating it). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/studio/ideas/[id]">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  if (!Body.safeParse(await req.json().catch(() => null)).success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const rows = await getDb()
    .update(ytIdeas)
    .set({ status: "dropped", updatedAt: new Date() })
    .where(and(eq(ytIdeas.id, id), ne(ytIdeas.status, "scripting")))
    .returning({ id: ytIdeas.id });
  if (!rows.length) return NextResponse.json({ error: "conflict" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
