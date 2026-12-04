import { auditLog, codeProjects, codingEvents, codingTasks, decrypt, integrations, settings, type Db } from "@nexi/db";
import { isOff, readSwitches, type CodeProgress, type CodeResult, type CodeRun, type VpsToBridge } from "@nexi/shared";
import { and, asc, eq, isNull, lte, or } from "drizzle-orm";
import type { NotifyEvent } from "./notify";
import type { UsageGate } from "./usage-gate";

/** A running task with no progress for this long belongs to a PC that went away. */
export const SILENT_TASK_MS = 30 * 60 * 1000;
const SILENT_ERROR = "The PC stopped during the task";
const BUSY_BACKOFF_MS = 2 * 60 * 1000;

type Deps = {
  db: Db;
  bridge: { isOnline(): boolean; send(m: VpsToBridge): boolean };
  gate: UsageGate;
  notify: (e: NotifyEvent) => Promise<void>;
  now?: () => Date;
};

/**
 * Decides which coding task the PC runs next and records what the PC reports. The PC runs one task
 * at a time on the owner's general Claude login, so a usage limit there pauses the general account.
 */
export function createCodingDispatch({ db, bridge, gate, notify, now = () => new Date() }: Deps) {
  async function tokenOf(accountId: number | null) {
    if (!accountId) return undefined;
    const [acc] = await db.select().from(integrations).where(eq(integrations.id, accountId));
    return acc ? { token: decrypt(acc.secretEnc), login: acc.login ?? "", kind: acc.kind } : undefined;
  }

  async function buildRun(task: typeof codingTasks.$inferSelect): Promise<CodeRun> {
    const [p] = await db.select().from(codeProjects).where(eq(codeProjects.id, task.projectId));
    const gh = await tokenOf(p!.githubAccountId);
    const dep = await tokenOf(p!.deployAccountId);
    return {
      type: "code.run",
      taskId: task.id,
      summary: task.summary,
      project: {
        kind: p!.kind,
        ...(p!.repo ? { repo: p!.repo } : {}),
        ...(p!.pcPath ? { pcPath: p!.pcPath } : {}),
        ...(p!.liveUrl ? { liveUrl: p!.liveUrl } : {}),
        deployTarget: p!.deployTarget,
        ...(p!.deployProjectId ? { deployProjectId: p!.deployProjectId } : {}),
      },
      credentials: {
        ...(gh ? { github: { token: gh.token, login: gh.login } } : {}),
        ...(dep && (dep.kind === "vercel" || dep.kind === "netlify") ? { deploy: { kind: dep.kind, token: dep.token } } : {}),
      },
    };
  }

  async function projectName(taskId: number) {
    const [r] = await db
      .select({ name: codeProjects.name })
      .from(codingTasks)
      .innerJoin(codeProjects, eq(codeProjects.id, codingTasks.projectId))
      .where(eq(codingTasks.id, taskId));
    return r?.name ?? "your project";
  }

  async function finish(taskId: number, set: Partial<typeof codingTasks.$inferInsert>, alert: NotifyEvent) {
    await db.update(codingTasks).set({ ...set, endedAt: now() }).where(eq(codingTasks.id, taskId));
    await db.insert(auditLog).values({ actor: "coding", action: `coding.${set.status}`, target: String(taskId), details: { prUrl: set.prUrl ?? null } });
    await notify(alert).catch((e) => console.error("coding alert failed", e));
  }

  return {
    async tick(): Promise<void> {
      const t = now();
      const running = await db.select().from(codingTasks).where(eq(codingTasks.status, "running"));
      const silent = (r: (typeof running)[number]) => !r.lastProgressAt || t.getTime() - r.lastProgressAt.getTime() > SILENT_TASK_MS;
      for (const r of running) {
        if (silent(r)) {
          await finish(
            r.id,
            { status: "failed", lastError: SILENT_ERROR },
            { title: `Alice stopped: ${await projectName(r.id)}`, body: "The PC stopped during the task. Nothing was merged. Start it again from the Code page.", url: "/code", urgent: true },
          );
        } else if (r.cancelRequestedAt && !r.cancelSentAt && bridge.send({ type: "code.cancel", taskId: r.id })) {
          await db.update(codingTasks).set({ cancelSentAt: t }).where(eq(codingTasks.id, r.id));
        }
      }
      if (running.some((r) => !silent(r))) return; // one task at a time
      if (!bridge.isOnline() || (await gate.isPaused("general"))) return;
      // Alice switched off on Home (or pause all): queued tasks wait.
      const [sw] = await db.select().from(settings).where(eq(settings.key, "agentSwitches"));
      if (isOff(readSwitches(sw?.value), "alice", t)) return;

      const [next] = await db
        .select()
        .from(codingTasks)
        .where(and(eq(codingTasks.status, "queued"), or(isNull(codingTasks.notBefore), lte(codingTasks.notBefore, t))))
        .orderBy(asc(codingTasks.createdAt), asc(codingTasks.id))
        .limit(1);
      if (!next) return;
      const run = await buildRun(next);
      const claimed = await db
        .update(codingTasks)
        .set({ status: "running", startedAt: t, lastProgressAt: t, cancelRequestedAt: null, cancelSentAt: null })
        .where(and(eq(codingTasks.id, next.id), eq(codingTasks.status, "queued")))
        .returning({ id: codingTasks.id });
      if (claimed.length === 0) return;
      if (!bridge.send(run)) {
        await db.update(codingTasks).set({ status: "queued" }).where(eq(codingTasks.id, next.id));
        return;
      }
      await db.insert(auditLog).values({ actor: "coding", action: "coding.dispatched", target: String(next.id), details: {} });
    },

    async onProgress(m: CodeProgress): Promise<void> {
      await db.insert(codingEvents).values({ taskId: m.taskId, agent: m.agent, text: m.text, at: now() });
      await db.update(codingTasks).set({ lastProgressAt: now() }).where(and(eq(codingTasks.id, m.taskId), eq(codingTasks.status, "running")));
    },

    async onResult(m: CodeResult): Promise<void> {
      const [task] = await db.select().from(codingTasks).where(eq(codingTasks.id, m.taskId));
      // Running, or failed by the 30-minute "PC stopped" timeout while the PC was in fact still working.
      const late = task?.status === "failed" && task.lastError === SILENT_ERROR;
      if (!task || (task.status !== "running" && !late)) return;
      if (late && (m.status === "limit" || m.status === "busy")) return;
      if (m.status === "limit") {
        const resetAt = m.resetAt ? new Date(m.resetAt) : new Date(now().getTime() + 60 * 60 * 1000);
        await gate.pause("general", resetAt);
        await db.update(codingTasks).set({ status: "queued", notBefore: resetAt, attempts: m.attempts }).where(eq(codingTasks.id, m.taskId));
        await db.insert(codingEvents).values({ taskId: m.taskId, agent: "bridge", text: `Claude usage limit reached. Paused until ${resetAt.toISOString()}.`, at: now() });
        return;
      }
      if (m.status === "busy") {
        // The PC is still on another task: try again in a little while, not on every tick.
        await db.update(codingTasks).set({ status: "queued", notBefore: new Date(now().getTime() + BUSY_BACKOFF_MS) }).where(eq(codingTasks.id, m.taskId));
        return;
      }
      const name = await projectName(m.taskId);
      const links = [m.prUrl, m.liveUrl].filter(Boolean).join("\n");
      const title = {
        done: `Alice finished: ${name}`,
        done_with_problem: `Alice finished, but check it: ${name}`,
        failed: `Alice could not finish: ${name}`,
        needs_ok: `Alice needs your OK: ${name}`,
      }[m.status];
      await finish(
        m.taskId,
        {
          status: m.status,
          result: m.summary,
          attempts: m.attempts,
          branch: m.branch ?? null,
          prUrl: m.prUrl ?? null,
          liveUrl: m.liveUrl ?? null,
          backupPath: m.backupPath ?? null,
          lastError: m.error ?? null,
        },
        { title, body: [m.summary, links].filter(Boolean).join("\n").slice(0, 600), url: "/code", urgent: true },
      );
    },
  };
}

export type CodingDispatch = ReturnType<typeof createCodingDispatch>;
