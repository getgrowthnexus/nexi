import { NextResponse } from "next/server";
import { eq, or } from "drizzle-orm";
import { auditLog, codeProjects, getDb, integrations } from "@nexi/db";
import { getSession } from "@/lib/session";

/** Removes a connected account (the owner confirmed in the UI). Refused while a project uses it. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/integrations/[id]">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const db = getDb();
  const users = await db
    .select({ id: codeProjects.id })
    .from(codeProjects)
    .where(or(eq(codeProjects.githubAccountId, id), eq(codeProjects.deployAccountId, id)))
    .limit(1);
  if (users.length) return NextResponse.json({ error: "in_use" }, { status: 409 });
  const [row] = await db
    .delete(integrations)
    .where(eq(integrations.id, id))
    .returning({ id: integrations.id, kind: integrations.kind, label: integrations.label });
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  await db.insert(auditLog).values({ actor: "owner", action: "integration.removed", target: String(id), details: { kind: row.kind, label: row.label } });
  return NextResponse.json({ ok: true });
}
