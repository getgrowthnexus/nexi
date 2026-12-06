import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@nexi/db";
import type { Db } from "@nexi/db";
import { createQueue, JOB_ACCOUNT, JOB_PRIORITY, type NexiQueue } from "./queue";
import { createUsageGate, UsageLimitError } from "./usage-gate";
import { BridgeOfflineError } from "./bridge-errors";

const migrationsFolder = fileURLToPath(new URL("../../../packages/db/drizzle", import.meta.url));

let pg: PGlite;
let server: PGLiteSocketServer;
let boss: PgBoss;
let db: Db;
let queue: NexiQueue;
let now = new Date();
const gate = () => createUsageGate(db, () => now);

beforeAll(async () => {
  pg = new PGlite();
  const d = drizzle(pg, { schema });
  await migrate(d, { migrationsFolder });
  db = d as unknown as Db;
  server = new PGLiteSocketServer({ db: pg, port: 54329, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  boss = new PgBoss({ connectionString: "postgres://postgres:postgres@127.0.0.1:54329/postgres", max: 5 });
  await boss.start();
  queue = createQueue({ boss, db, gate: gate(), pollingIntervalSeconds: 1 });
  await queue.start();
}, 120_000);

afterAll(async () => {
  await queue?.stop();
  await server?.stop();
  await pg?.close();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 15_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out waiting");
    await sleep(100);
  }
}

describe("queue config", () => {
  it("routes coding to the coding account and everything else to general", () => {
    expect(JOB_ACCOUNT.coding).toBe("coding");
    expect(JOB_ACCOUNT.client_reply).toBe("general");
    expect(JOB_ACCOUNT.manager_chat).toBe("general");
    expect(JOB_ACCOUNT.youtube).toBe("coding"); // Mahi uses the idle second login
  });

  it("orders priorities client_reply > approval_followup > coding > youtube > report", () => {
    expect(JOB_PRIORITY.client_reply).toBe(1);
    expect(JOB_PRIORITY.approval_followup).toBe(2);
    expect(JOB_PRIORITY.coding).toBe(3);
    expect(JOB_PRIORITY.youtube).toBe(4);
    expect(JOB_PRIORITY.report).toBe(5);
    expect(JOB_PRIORITY.manager_chat).toBe(1);
    expect(JOB_PRIORITY.brief).toBe(1);
  });
});

describe("queue with pg-boss", () => {
  it("coding jobs never run two at once", async () => {
    let running = 0;
    let maxRunning = 0;
    let done = 0;
    queue.registerWorker("coding", async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await sleep(300);
      running--;
      done++;
    });
    await Promise.all([1, 2, 3].map((i) => queue.enqueue("coding", { i })));
    await until(() => done === 3, 30_000);
    expect(maxRunning).toBe(1);
  }, 60_000);

  it("handler throwing UsageLimitError pauses the account and re-enqueues the job at resetAt", async () => {
    now = new Date();
    const resetAt = new Date(Date.now() + 60 * 60 * 1000);
    let calls = 0;
    queue.registerWorker("report", async () => {
      calls++;
      throw new UsageLimitError(resetAt);
    });
    await queue.enqueue("report", { r: 1 });
    await until(() => calls === 1);
    await sleep(500);
    expect(await gate().isPaused("general")).toEqual(resetAt);
    const waiting = await queue.pendingFor("report");
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.startAfter.getTime()).toBe(resetAt.getTime());
    expect(calls).toBe(1);
  }, 60_000);

  it("a job that needs the offline PC bridge is re-enqueued 60s later, not failed", async () => {
    await gate().pause("general", new Date(0)); // clear the pause left by the usage-limit test
    let calls = 0;
    queue.registerWorker("youtube", async () => {
      calls++;
      throw new BridgeOfflineError();
    });
    const before = Date.now();
    await queue.enqueue("youtube", { y: 1 });
    await until(() => calls === 1);
    await sleep(500);
    const waiting = await queue.pendingFor("youtube");
    expect(waiting).toHaveLength(1);
    const delay = waiting[0]!.startAfter.getTime() - before;
    expect(delay).toBeGreaterThanOrEqual(59_000);
    expect(delay).toBeLessThan(75_000);
    expect(calls).toBe(1);
  }, 60_000);

  it("singletonKey de-duplicates the same job", async () => {
    let seen = 0;
    queue.registerWorker("approval_followup", async () => {
      seen++;
    });
    const a = await queue.enqueue("approval_followup", { id: 7 }, { singletonKey: "approval-7" });
    const b = await queue.enqueue("approval_followup", { id: 7 }, { singletonKey: "approval-7" });
    expect(a).toBeTruthy();
    expect(b).toBeNull();
  }, 60_000);
});
