import { jobKeys, type Db } from "@nexi/db";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { BridgeOfflineError } from "./bridge-errors";
import { UsageLimitError, type Account, type UsageGate } from "./usage-gate";

const BRIDGE_RETRY_MS = 60_000;

export type JobType =
  | "client_reply"
  | "approval_followup"
  | "coding"
  | "youtube"
  | "report"
  | "manager_chat"
  | "brief";

/** 1 = most urgent. */
export const JOB_PRIORITY: Record<JobType, number> = {
  client_reply: 1,
  manager_chat: 1,
  brief: 1,
  approval_followup: 2,
  coding: 3,
  youtube: 4,
  report: 5,
};

export const JOB_ACCOUNT: Record<JobType, Account> = {
  client_reply: "general",
  manager_chat: "general",
  brief: "general",
  approval_followup: "general",
  coding: "coding",
  // Mahi uses the second login: on the VPS it is otherwise idle (coding runs on the PC's login).
  youtube: "coding",
  report: "general",
};

export type NexiJob<T = Record<string, unknown>> = { id: string; type: JobType; data: T };
export type JobHandler = (job: NexiJob) => Promise<void>;
type Envelope = { type: JobType; data: Record<string, unknown> };

/**
 * One pg-boss queue per Claude account, so priorities compare across job types
 * and the coding account runs exactly one job at a time.
 */
const QUEUE: Record<Account, string> = { general: "nexi-general", coding: "nexi-coding" };
const CONCURRENCY: Record<Account, number> = { general: 3, coding: 1 };

/** pg-boss runs higher numbers first; our scale runs 1 first. */
const toBossPriority = (p: number) => 10 - p;

export type NexiQueue = ReturnType<typeof createQueue>;

export function createQueue(opts: { boss: PgBoss; db: Db; gate: UsageGate; pollingIntervalSeconds?: number }) {
  const { boss, db, gate } = opts;
  const handlers = new Map<JobType, JobHandler>();

  async function send(type: JobType, data: Record<string, unknown>, o: { startAfter?: Date } = {}) {
    const account = JOB_ACCOUNT[type];
    return boss.send(QUEUE[account], { type, data } satisfies Envelope, {
      priority: toBossPriority(JOB_PRIORITY[type]),
      ...(o.startAfter ? { startAfter: o.startAfter } : {}),
    });
  }

  /** Claims singletonKey in job_keys; false when it was already claimed. */
  async function claimKey(key: string): Promise<boolean> {
    const rows = await db.insert(jobKeys).values({ key }).onConflictDoNothing().returning({ key: jobKeys.key });
    return rows.length === 1;
  }

  async function run(account: Account, id: string, env: Envelope) {
    const pausedUntil = await gate.isPaused(account);
    if (pausedUntil) {
      await send(env.type, env.data, { startAfter: pausedUntil });
      return;
    }
    const handler = handlers.get(env.type);
    if (!handler) throw new Error(`No worker registered for job type ${env.type}`);
    try {
      await handler({ id, type: env.type, data: env.data });
    } catch (err) {
      if (err instanceof UsageLimitError) {
        await gate.pause(account, err.resetAt);
        await send(env.type, env.data, { startAfter: err.resetAt });
        return;
      }
      if (err instanceof BridgeOfflineError) {
        // PC is off or offline: wait and try again. Never counts as a failure.
        await send(env.type, env.data, { startAfter: new Date(Date.now() + BRIDGE_RETRY_MS) });
        return;
      }
      throw err;
    }
  }

  return {
    async start() {
      for (const account of Object.keys(QUEUE) as Account[]) {
        await boss.createQueue(QUEUE[account], { retryLimit: 3, retryDelay: 30, retryBackoff: true });
        await boss.work<Envelope>(
          QUEUE[account],
          { localConcurrency: CONCURRENCY[account], pollingIntervalSeconds: opts.pollingIntervalSeconds ?? 2 },
          async ([job]) => {
            if (job) await run(account, job.id, job.data);
          },
        );
      }
    },

    async stop() {
      await boss.stop({ graceful: true, timeout: 5_000 });
    },

    /** Returns the job id, or null when a job with the same singletonKey was already enqueued. */
    async enqueue(type: JobType, data: Record<string, unknown>, o: { singletonKey?: string; startAfter?: Date } = {}) {
      if (o.singletonKey && !(await claimKey(o.singletonKey))) return null;
      const id = await send(type, data, { startAfter: o.startAfter });
      if (o.singletonKey && id) await db.update(jobKeys).set({ jobId: id }).where(eq(jobKeys.key, o.singletonKey));
      return id;
    },

    registerWorker(type: JobType, handler: JobHandler) {
      handlers.set(type, handler);
    },

    /** Jobs of this type that are queued and not yet started. */
    async pendingFor(type: JobType): Promise<{ id: string; startAfter: Date }[]> {
      const jobs = await boss.findJobs<Envelope>(QUEUE[JOB_ACCOUNT[type]], { queued: true });
      return jobs.filter((j) => j.data.type === type).map((j) => ({ id: j.id, startAfter: j.startAfter }));
    },
  };
}
