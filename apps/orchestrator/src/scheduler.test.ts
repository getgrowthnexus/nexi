import { describe, expect, it } from "vitest";
import { createTestDb } from "@nexi/db/testing";
import { getSetting, setSetting } from "./pipelines/brief";
import { createScheduler } from "./scheduler";

async function setup(opts: { now: () => Date; ready?: number[]; chats?: number[]; online?: boolean; codingTicks?: { n: number }; portalSyncs?: { n: number } }) {
  const db = await createTestDb();
  const jobs: { type: string; data: Record<string, unknown> }[] = [];
  const keys = new Set<string>();
  const scheduler = createScheduler({
    db,
    queue: {
      async enqueue(type, data, o) {
        if (o?.singletonKey) {
          if (keys.has(o.singletonKey)) return null;
          keys.add(o.singletonKey);
        }
        jobs.push({ type, data });
        return "id";
      },
    },
    executor: { findReady: async () => (opts.ready ?? []).map((id) => ({ id, key: `approval:${id}:1` })) },
    hasUnansweredChat: async () => opts.chats ?? [],
    isBridgeOnline: () => opts.online ?? true,
    tz: async () => "Asia/Karachi",
    now: opts.now,
    coding: opts.codingTicks ? { tick: async () => void opts.codingTicks!.n++ } : undefined,
    portal: opts.portalSyncs ? { sync: async () => void opts.portalSyncs!.n++, everyMs: 10 * 60 * 1000 } : undefined,
  });
  return { db, jobs, scheduler };
}

// 02:00 UTC = 07:00 Karachi; 03:00 UTC = 08:00 Karachi.
const at = (iso: string) => () => new Date(iso);

describe("scheduler tick", () => {
  it("each tick also lets the coding dispatch pick the next task", async () => {
    const codingTicks = { n: 0 };
    const { scheduler } = await setup({ now: at("2026-11-28T02:00:00Z"), codingTicks });
    await scheduler.tick();
    await scheduler.tick();
    expect(codingTicks.n).toBe(2);
  });

  it("reads the portal once per sync window", async () => {
    const portalSyncs = { n: 0 };
    let t = new Date("2026-12-09T10:00:00Z");
    const { scheduler } = await setup({ now: () => t, portalSyncs });
    await scheduler.tick();
    await scheduler.tick();
    expect(portalSyncs.n).toBe(1);
    t = new Date("2026-12-09T10:10:00Z");
    await scheduler.tick();
    expect(portalSyncs.n).toBe(2);
  });

  it("queues each approved approval once across ticks", async () => {
    const { jobs, scheduler } = await setup({ now: at("2026-11-27T02:00:00Z"), ready: [7] });
    await scheduler.tick();
    await scheduler.tick();
    expect(jobs.filter((j) => j.type === "approval_followup")).toEqual([{ type: "approval_followup", data: { approvalId: 7 } }]);
  });

  it("queues each unanswered chat message once", async () => {
    const { jobs, scheduler } = await setup({ now: at("2026-11-27T02:00:00Z"), chats: [3] });
    await scheduler.tick();
    await scheduler.tick();
    expect(jobs.filter((j) => j.type === "manager_chat")).toHaveLength(1);
  });

  it("queues a requested brief once", async () => {
    const { db, jobs, scheduler } = await setup({ now: at("2026-11-27T02:00:00Z") });
    await setSetting(db, "briefRequest", { since: "2026-11-26T20:00:00.000Z", requestedAt: "2026-11-27T01:59:00.000Z" });
    await scheduler.tick();
    await scheduler.tick();
    expect(jobs.filter((j) => j.type === "brief")).toEqual([{ type: "brief", data: { since: "2026-11-26T20:00:00.000Z", source: "visit" } }]);
  });

  it("does not queue the daily brief before 08:00 owner time", async () => {
    const { jobs, scheduler } = await setup({ now: at("2026-11-27T02:59:00Z") });
    await scheduler.tick();
    expect(jobs.filter((j) => j.type === "brief")).toHaveLength(0);
  });

  it("queues the daily brief once at or after 08:00 owner time", async () => {
    let now = new Date("2026-11-27T03:00:00Z");
    const { db, jobs, scheduler } = await setup({ now: () => now });
    await scheduler.tick();
    now = new Date("2026-11-27T09:00:00Z");
    await scheduler.tick();
    const briefs = jobs.filter((j) => j.type === "brief");
    expect(briefs).toHaveLength(1);
    expect(briefs[0]!.data.since).toBe("2026-11-26T03:00:00.000Z");
    expect(await getSetting(db, "lastDailyBrief")).toBe("2026-11-27");
  });

  it("the daily brief waits while its switch is off, and goes out when it is on again", async () => {
    let now = new Date("2026-11-27T03:00:00Z");
    const { db, jobs, scheduler } = await setup({ now: () => now });
    await setSetting(db, "agentSwitches", { all: { until: "2026-11-27T05:00:00.000Z" } });
    await scheduler.tick();
    expect(jobs.filter((j) => j.type === "brief")).toHaveLength(0);
    now = new Date("2026-11-27T05:00:01Z");
    await scheduler.tick();
    expect(jobs.filter((j) => j.type === "brief")).toHaveLength(1);
  });

  it("writes the live status with bridge state", async () => {
    const { db, scheduler } = await setup({ now: at("2026-11-27T02:00:00Z"), online: false });
    await scheduler.tick();
    expect(await getSetting(db, "status")).toEqual({ bridgeOnline: false, at: "2026-11-27T02:00:00.000Z" });
  });
});

describe("brief source (I7)", () => {
  it("passes the request's source to the job so a visit brief does not buzz the phone", async () => {
    const { db, jobs, scheduler } = await setup({ now: at("2026-11-27T02:00:00Z") });
    await setSetting(db, "briefRequest", { since: "2026-11-26T20:00:00.000Z", requestedAt: "2026-11-27T01:59:00.000Z", source: "visit" });
    await scheduler.tick();
    expect(jobs.find((j) => j.type === "brief")!.data).toEqual({ since: "2026-11-26T20:00:00.000Z", source: "visit" });
  });
  it("the daily brief is marked daily", async () => {
    const { jobs, scheduler } = await setup({ now: at("2026-11-27T03:00:00Z") });
    await scheduler.tick();
    expect(jobs.find((j) => j.type === "brief")!.data).toMatchObject({ source: "daily" });
  });
});
