import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { auditLog, codeProjects, codingEvents, codingTasks, encrypt, integrations, settings } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import type { VpsToBridge } from "@nexi/shared";
import { eq } from "drizzle-orm";
import { createCodingDispatch } from "./coding-dispatch";
import { createUsageGate } from "./usage-gate";
import type { NotifyEvent } from "./notify";

const TOKEN = "ghp_SECRET_TOKEN_123";
const NOW = new Date("2026-11-28T12:00:00Z");

beforeAll(() => {
  process.env.NEXI_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

async function setup(opts: { online?: boolean } = {}) {
  const db = await createTestDb();
  const [gh] = await db.insert(integrations).values({ kind: "github", label: "Main", login: "getgrowthnexus", secretEnc: encrypt(TOKEN), last4: "_123" }).returning();
  const [p] = await db
    .insert(codeProjects)
    .values({ name: "juc site", kind: "repo", githubAccountId: gh!.id, repo: "getgrowthnexus/juc", liveUrl: "https://juc.example", deployTarget: "vps" })
    .returning();
  const sent: VpsToBridge[] = [];
  const alerts: NotifyEvent[] = [];
  let now = NOW;
  const gate = createUsageGate(db, () => now);
  const dispatch = createCodingDispatch({
    db,
    bridge: { isOnline: () => opts.online ?? true, send: (m) => (sent.push(m), true) },
    gate,
    notify: async (e) => void alerts.push(e),
    now: () => now,
  });
  const addTask = async (summary: string, createdAt = NOW) =>
    (await db.insert(codingTasks).values({ projectId: p!.id, summary, size: "small", status: "queued", createdAt }).returning())[0]!;
  return { db, dispatch, sent, alerts, gate, addTask, setNow: (d: Date) => (now = d) };
}

const statusOf = async (db: Awaited<ReturnType<typeof setup>>["db"], id: number) =>
  (await db.select().from(codingTasks).where(eq(codingTasks.id, id)))[0]!;

describe("coding dispatch", () => {
  it("dispatches the oldest queued task once, with credentials, and nothing while one runs", async () => {
    const { db, dispatch, sent, addTask } = await setup();
    const older = await addTask("first", new Date("2026-11-28T10:00:00Z"));
    await addTask("second", new Date("2026-11-28T11:00:00Z"));
    await dispatch.tick();
    await dispatch.tick();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "code.run",
      taskId: older.id,
      summary: "first",
      project: { kind: "repo", repo: "getgrowthnexus/juc", liveUrl: "https://juc.example", deployTarget: "vps" },
      credentials: { github: { token: TOKEN, login: "getgrowthnexus" } },
    });
    expect((await statusOf(db, older.id)).status).toBe("running");
  });

  it("does nothing while the bridge is offline or the general account is paused", async () => {
    const off = await setup({ online: false });
    await off.addTask("x");
    await off.dispatch.tick();
    expect(off.sent).toHaveLength(0);

    const paused = await setup();
    await paused.addTask("x");
    await paused.gate.pause("general", new Date("2026-11-28T15:00:00Z"));
    await paused.dispatch.tick();
    expect(paused.sent).toHaveLength(0);
  });

  it("Alice switched off: queued tasks wait, and go once she is on again", async () => {
    const { db, dispatch, sent, addTask, setNow } = await setup();
    await addTask("x");
    await db.insert(settings).values({ key: "agentSwitches", value: { alice: { until: "2026-11-28T15:00:00.000Z" } } });
    await dispatch.tick();
    expect(sent).toHaveLength(0);
    setNow(new Date("2026-11-28T15:00:01Z"));
    await dispatch.tick();
    expect(sent).toHaveLength(1);
  });

  it("a usage limit pauses general and requeues the task after the reset", async () => {
    const { db, dispatch, gate, addTask } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    await dispatch.onResult({ type: "code.result", taskId: t.id, status: "limit", summary: "", attempts: 1, resetAt: "2026-11-28T17:00:00.000Z" });
    expect(await gate.isPaused("general")).toEqual(new Date("2026-11-28T17:00:00Z"));
    const row = await statusOf(db, t.id);
    expect(row.status).toBe("queued");
    expect(row.notBefore).toEqual(new Date("2026-11-28T17:00:00Z"));
  });

  it("a finished task stores PR and live links and alerts the owner", async () => {
    const { db, dispatch, alerts, addTask } = await setup();
    const t = await addTask("Fix the button");
    await dispatch.tick();
    await dispatch.onResult({
      type: "code.result",
      taskId: t.id,
      status: "done",
      summary: "Button fixed and merged. Deploy is yours.",
      branch: "nexi/1-fix-the-button",
      prUrl: "https://github.com/getgrowthnexus/juc/pull/9",
      liveUrl: "https://juc.example",
      attempts: 1,
    });
    const row = await statusOf(db, t.id);
    expect(row).toMatchObject({ status: "done", prUrl: "https://github.com/getgrowthnexus/juc/pull/9", result: "Button fixed and merged. Deploy is yours.", attempts: 1 });
    expect(row.endedAt).toBeInstanceOf(Date);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.body).toContain("pull/9");
    expect(alerts[0]!.urgent).toBe(true);
  });

  it("a failed task alerts as urgent with the reason", async () => {
    const { dispatch, alerts, addTask } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    await dispatch.onResult({ type: "code.result", taskId: t.id, status: "failed", summary: "Tests still fail", attempts: 3, error: "2 tests fail" });
    expect(alerts[0]).toMatchObject({ urgent: true });
    expect(alerts[0]!.body).toContain("Tests still fail");
  });

  it("a running task silent for 30 minutes fails with 'The PC stopped during the task'", async () => {
    const { db, dispatch, alerts, addTask, setNow } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    setNow(new Date(NOW.getTime() + 29 * 60 * 1000));
    await dispatch.tick();
    expect((await statusOf(db, t.id)).status).toBe("running");
    setNow(new Date(NOW.getTime() + 31 * 60 * 1000));
    await dispatch.tick();
    const row = await statusOf(db, t.id);
    expect(row).toMatchObject({ status: "failed", lastError: "The PC stopped during the task" });
    expect(alerts).toHaveLength(1);
  });

  it("progress events are stored in order and keep the task alive", async () => {
    const { db, dispatch, addTask, setNow } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    setNow(new Date(NOW.getTime() + 20 * 60 * 1000));
    await dispatch.onProgress({ type: "code.progress", taskId: t.id, agent: "alice", text: "Reading files" });
    await dispatch.onProgress({ type: "code.progress", taskId: t.id, agent: "iqra", text: "Running tests" });
    expect((await db.select().from(codingEvents)).map((e) => e.text)).toEqual(["Reading files", "Running tests"]);
    setNow(new Date(NOW.getTime() + 45 * 60 * 1000));
    await dispatch.tick();
    expect((await statusOf(db, t.id)).status).toBe("running");
  });

  it("a cancel request on a running task sends code.cancel once", async () => {
    const { db, dispatch, sent, addTask } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    await db.update(codingTasks).set({ cancelRequestedAt: NOW }).where(eq(codingTasks.id, t.id));
    await dispatch.tick();
    await dispatch.tick();
    expect(sent.filter((m) => m.type === "code.cancel")).toEqual([{ type: "code.cancel", taskId: t.id }]);
  });

  it("busy from the PC puts the task back in the queue", async () => {
    const { db, dispatch, addTask } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    await dispatch.onResult({ type: "code.result", taskId: t.id, status: "busy", summary: "", attempts: 0 });
    expect((await statusOf(db, t.id)).status).toBe("queued");
  });

  it("credentials never reach coding_events or audit_log", async () => {
    const { db, dispatch, addTask } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    await dispatch.onProgress({ type: "code.progress", taskId: t.id, agent: "bridge", text: "Cloning" });
    await dispatch.onResult({ type: "code.result", taskId: t.id, status: "done", summary: "ok", attempts: 1 });
    const text = JSON.stringify([await db.select().from(codingEvents), await db.select().from(auditLog), await db.select().from(codingTasks)]);
    expect(text).not.toContain(TOKEN);
  });

  it("final review I7: a result that arrives after the 30-minute 'PC stopped' timeout still replaces it", async () => {
    const { db, dispatch, alerts, addTask, setNow } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    setNow(new Date(NOW.getTime() + 31 * 60 * 1000));
    await dispatch.tick();
    expect((await statusOf(db, t.id)).status).toBe("failed");
    await dispatch.onResult({ type: "code.result", taskId: t.id, status: "done", summary: "Merged after all", prUrl: "https://github.com/x/juc/pull/4", attempts: 1 });
    const row = await statusOf(db, t.id);
    expect(row).toMatchObject({ status: "done", prUrl: "https://github.com/x/juc/pull/4", lastError: null });
    expect(alerts).toHaveLength(2);
  });

  it("final review I7: busy backs off for 2 minutes instead of retrying every tick", async () => {
    const { db, dispatch, sent, addTask } = await setup();
    const t = await addTask("x");
    await dispatch.tick();
    await dispatch.onResult({ type: "code.result", taskId: t.id, status: "busy", summary: "", attempts: 0 });
    expect((await statusOf(db, t.id)).notBefore).toEqual(new Date(NOW.getTime() + 2 * 60 * 1000));
    await dispatch.tick();
    expect(sent.filter((m) => m.type === "code.run")).toHaveLength(1);
  });
});

