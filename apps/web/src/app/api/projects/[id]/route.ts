import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auditLog, codeProjects, codingTasks, getDb } from "@nexi/db";
import { getSession } from "@/lib/session";

const Patch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  aliases: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  liveUrl: z.union([z.url().max(500), z.literal("")]).optional(),
  deployTarget: z.enum(["vercel", "netlify", "vps", "none"]).optional(),
  deployProjectId: z.string().trim().max(120).optional(),
});

/** The owner fixes a project Nexi learned from chat. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const p = parsed.data;
  const [row] = await getDb()
    .update(codeProjects)
    .set({
      ...(p.name !== undefined ? { name: p.name.toLowerCase() } : {}),
      ...(p.aliases !== undefined ? { aliases: p.aliases.map((a) => a.toLowerCase()) } : {}),
      ...(p.liveUrl !== undefined ? { liveUrl: p.liveUrl || null } : {}),
      ...(p.deployTarget !== undefined ? { deployTarget: p.deployTarget } : {}),
      ...(p.deployProjectId !== undefined ? { deployProjectId: p.deployProjectId || null } : {}),
    })
    .where(eq(codeProjects.id, id))
    .returning({ id: codeProjects.id });
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  await getDb().insert(auditLog).values({ actor: "owner", action: "code_project.edited", target: String(id) });
  return NextResponse.json({ ok: true });
}

/** Removing a project the owner confirmed; refused while tasks point at it. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const db = getDb();
  const used = await db.select({ id: codingTasks.id }).from(codingTasks).where(eq(codingTasks.projectId, id)).limit(1);
  if (used.length) return NextResponse.json({ error: "in_use" }, { status: 409 });
  const [row] = await db.delete(codeProjects).where(eq(codeProjects.id, id)).returning({ id: codeProjects.id });
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  await db.insert(auditLog).values({ actor: "owner", action: "code_project.removed", target: String(id) });
  return NextResponse.json({ ok: true });
}
