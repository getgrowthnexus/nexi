import { approvals, auditLog, codeProjects, codingTasks, integrations, type Db } from "@nexi/db";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

/** What Nexi returns for one owner message: her reply, plus a coding task or a newly learned project. */
export const ManagerTurn = z.object({
  reply: z.string().min(1),
  coding: z
    .object({
      projectName: z.string().min(1),
      summary: z.string().min(1).max(2000),
      size: z.enum(["small", "big"]),
    })
    .optional(),
  newProject: z
    .object({
      name: z.string().min(1).max(80),
      aliases: z.array(z.string().min(1).max(80)).max(10),
      kind: z.enum(["repo", "pc_git", "pc_folder"]),
      githubLogin: z.string().optional(),
      repo: z.string().optional(),
      pcPath: z.string().optional(),
      liveUrl: z.string().optional(),
      deployTarget: z.enum(["vercel", "netlify", "vps", "none"]),
    })
    .optional(),
  /** Work for Mahi in Studio: new video ideas for a channel, or the script for one of its ideas. */
  studio: z
    .object({
      channelName: z.string().min(1).max(80),
      kind: z.enum(["ideas", "script"]),
      ideaTitle: z.string().max(200).optional(),
      note: z.string().max(500).optional(),
    })
    .optional(),
});
export type ManagerTurn = z.infer<typeof ManagerTurn>;

const norm = (s: string) => s.trim().toLowerCase();

/** Known projects as plain lines for Nexi's input, so she matches names instead of guessing. */
export async function knownProjectsText(db: Db): Promise<string> {
  const rows = await db.select().from(codeProjects).orderBy(asc(codeProjects.name));
  if (rows.length === 0) return "No code projects yet.";
  return rows
    .map((p) => {
      const also = p.aliases.length ? ` (also: ${p.aliases.join(", ")})` : "";
      const where = p.kind === "repo" ? `repo ${p.repo ?? "?"}` : `PC folder ${p.pcPath ?? "?"}`;
      return `- ${p.name}${also} - ${where}, deploys: ${p.deployTarget}${p.liveUrl ? `, live: ${p.liveUrl}` : ""}`;
    })
    .join("\n");
}

/** The one project this name means, or undefined when none or more than one match (then Nexi asks). */
async function findProject(db: Db, name: string) {
  const n = norm(name);
  const rows = await db.select().from(codeProjects);
  const byName = rows.filter((p) => p.name === n);
  if (byName.length === 1) return byName[0];
  const matches = rows.filter((p) => p.name === n || p.aliases.some((a) => norm(a) === n));
  return matches.length === 1 ? matches[0] : undefined;
}

async function onlyAccount(db: Db, kind: "vercel" | "netlify") {
  const rows = await db.select({ id: integrations.id }).from(integrations).where(eq(integrations.kind, kind));
  return rows.length === 1 ? rows[0]!.id : null;
}

async function saveProject(db: Db, p: NonNullable<ManagerTurn["newProject"]>) {
  if (await findProject(db, p.name)) return; // never overwrite or duplicate a known project from chat
  let githubAccountId: number | null = null;
  if (p.githubLogin) {
    const gh = await db.select().from(integrations).where(eq(integrations.kind, "github"));
    githubAccountId = gh.find((a) => a.login && norm(a.login) === norm(p.githubLogin!))?.id ?? null;
  }
  const deployAccountId = p.deployTarget === "vercel" || p.deployTarget === "netlify" ? await onlyAccount(db, p.deployTarget) : null;
  const [row] = await db
    .insert(codeProjects)
    .values({
      name: norm(p.name),
      aliases: p.aliases.map(norm),
      kind: p.kind,
      githubAccountId,
      repo: p.repo ?? null,
      pcPath: p.pcPath ?? null,
      liveUrl: p.liveUrl ?? null,
      deployTarget: p.deployTarget,
      deployAccountId,
    })
    .returning({ id: codeProjects.id });
  await db.insert(auditLog).values({ actor: "manager", action: "code_project.learned", target: String(row!.id), details: { name: p.name } });
}

/**
 * Turns Nexi's structured chat turn into a project and/or a coding task. Small tasks are queued at once;
 * big ones wait for the owner's Start (a coding_start approval). An unknown project creates nothing:
 * Nexi's reply already asks the owner for it.
 */
export async function intakeCoding(
  db: Db,
  turn: ManagerTurn,
  deps: { onApprovalCreated?: (approvalId: number) => Promise<void> },
): Promise<{ taskId?: number; unknownProject?: string }> {
  if (turn.newProject) await saveProject(db, turn.newProject);
  if (!turn.coding) return {};
  const project = await findProject(db, turn.coding.projectName);
  if (!project) return { unknownProject: turn.coding.projectName };

  const { summary, size } = turn.coding;
  const [task] = await db
    .insert(codingTasks)
    .values({ projectId: project.id, summary, size, status: size === "small" ? "queued" : "waiting_start" })
    .returning({ id: codingTasks.id });
  await db.insert(auditLog).values({ actor: "manager", action: "coding.task_created", target: String(task!.id), details: { project: project.name, size } });
  if (size === "big") {
    const [a] = await db
      .insert(approvals)
      .values({ kind: "coding_start", payload: { taskId: task!.id }, preview: summary, reason: `Big coding task on ${project.name}: press Approve to start` })
      .returning({ id: approvals.id });
    await deps.onApprovalCreated?.(a!.id).catch((e) => console.error("approval alert failed", e));
  }
  return { taskId: task!.id };
}

/** Owner pressed Approve on a big task: it joins the queue. */
export async function startApprovedTask(db: Db, taskId: number): Promise<void> {
  await db.update(codingTasks).set({ status: "queued" }).where(and(eq(codingTasks.id, taskId), eq(codingTasks.status, "waiting_start")));
}
