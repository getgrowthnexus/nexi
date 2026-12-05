import "server-only";
import { and, asc, desc, eq, gt, gte, inArray } from "drizzle-orm";
import { codeProjects, codingEvents, codingTasks, getDb } from "@nexi/db";
import { toPlainText } from "@nexi/shared";

export type CodingStep = { id: number; agent: string; text: string; at: string };
export type CodingTaskView = {
  id: number;
  project: string;
  summary: string;
  size: "small" | "big";
  status: string;
  prUrl: string | null;
  branch: string | null;
  liveUrl: string | null;
  backupPath: string | null;
  result: string | null;
  lastError: string | null;
  createdAt: string;
  endedAt: string | null;
};
export type CodeProjectView = {
  id: number;
  name: string;
  aliases: string[];
  kind: string;
  repo: string | null;
  pcPath: string | null;
  liveUrl: string | null;
  deployTarget: string;
  deployProjectId: string | null;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function select() {
  return getDb()
    .select({
      id: codingTasks.id,
      project: codeProjects.name,
      summary: codingTasks.summary,
      size: codingTasks.size,
      status: codingTasks.status,
      prUrl: codingTasks.prUrl,
      branch: codingTasks.branch,
      liveUrl: codingTasks.liveUrl,
      backupPath: codingTasks.backupPath,
      result: codingTasks.result,
      lastError: codingTasks.lastError,
      createdAt: codingTasks.createdAt,
      endedAt: codingTasks.endedAt,
    })
    .from(codingTasks)
    .innerJoin(codeProjects, eq(codeProjects.id, codingTasks.projectId));
}

type Row = Awaited<ReturnType<typeof select>>[number];
const view = (r: Row): CodingTaskView => ({
  ...r,
  result: r.result ? toPlainText(r.result) : null,
  createdAt: r.createdAt.toISOString(),
  endedAt: iso(r.endedAt),
});

/** Everything the Code page shows: the running task with its steps, the queue, recent results. */
export async function codingOverview() {
  const [running] = await select().where(eq(codingTasks.status, "running")).limit(1);
  const queue = await select()
    .where(inArray(codingTasks.status, ["queued", "waiting_start"]))
    .orderBy(asc(codingTasks.createdAt));
  const recent = await select()
    .where(inArray(codingTasks.status, ["done", "done_with_problem", "failed", "needs_ok", "cancelled"]))
    .orderBy(desc(codingTasks.endedAt), desc(codingTasks.id))
    .limit(20);
  const steps = running ? await stepsAfter(running.id, 0) : [];
  return { running: running ? view(running) : null, steps, queue: queue.map(view), recent: recent.map(view) };
}

export async function stepsAfter(taskId: number, afterId: number, limit = 200): Promise<CodingStep[]> {
  const rows = await getDb()
    .select()
    .from(codingEvents)
    .where(and(eq(codingEvents.taskId, taskId), gt(codingEvents.id, afterId)))
    .orderBy(asc(codingEvents.id))
    .limit(limit);
  return rows.map((e) => ({ id: e.id, agent: e.agent, text: toPlainText(e.text), at: e.at.toISOString() }));
}

/** Coding events of any task after an id (for the live stream), plus a signature of task statuses. */
export async function codingLive(afterEventId: number) {
  const events = await getDb().select().from(codingEvents).where(gt(codingEvents.id, afterEventId)).orderBy(asc(codingEvents.id)).limit(200);
  const statuses = await getDb()
    .select({ id: codingTasks.id, status: codingTasks.status })
    .from(codingTasks)
    .where(inArray(codingTasks.status, ["queued", "waiting_start", "running"]));
  return {
    events: events.map((e) => ({ id: e.id, taskId: e.taskId, agent: e.agent, text: toPlainText(e.text), at: e.at.toISOString() })),
    signature: statuses
      .map((s) => `${s.id}:${s.status}`)
      .sort()
      .join(","),
  };
}

/** Failed, stuck or "check it" tasks from the last 7 days, for the strip on Home. */
export async function codingNeedsYou(now = new Date()): Promise<CodingTaskView[]> {
  const rows = await select()
    .where(and(inArray(codingTasks.status, ["failed", "needs_ok", "done_with_problem"]), gte(codingTasks.endedAt, new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000))))
    .orderBy(desc(codingTasks.endedAt))
    .limit(5);
  return rows.map(view);
}

export async function codeProjectsView(): Promise<CodeProjectView[]> {
  const rows = await getDb().select().from(codeProjects).orderBy(asc(codeProjects.name));
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    kind: p.kind,
    repo: p.repo,
    pcPath: p.pcPath,
    liveUrl: p.liveUrl,
    deployTarget: p.deployTarget,
    deployProjectId: p.deployProjectId,
  }));
}
