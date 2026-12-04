import { describe, expect, it } from "vitest";
import type { BridgeToVps, CodeRun } from "@nexi/shared";
import { codingLogLine, createCodingHost, createOutbox } from "./coding-host";

const run = (taskId: number): CodeRun => ({
  type: "code.run",
  taskId,
  summary: "x",
  project: { kind: "repo", repo: "a/b", deployTarget: "none" },
  credentials: { github: { token: "ghp_T", login: "a" } },
});
const tick = () => new Promise((r) => setTimeout(r, 10));

describe("coding host", () => {
  it("a second code.run while one runs is answered busy", async () => {
    const reports: BridgeToVps[] = [];
    let finish!: () => void;
    const host = createCodingHost({ report: (m) => reports.push(m), run: () => new Promise<void>((r) => (finish = r)) });
    expect(host.handle(run(1))).toBe(true);
    expect(host.handle(run(2))).toBe(true);
    expect(reports).toEqual([{ type: "code.result", taskId: 2, status: "busy", summary: "Another coding task is running", attempts: 0 }]);
    finish();
    await tick();
    expect(host.busy()).toBe(false);
  });

  it("code.cancel aborts the running task", async () => {
    let signal: AbortSignal | undefined;
    const host = createCodingHost({ report: () => {}, run: (_r, s) => ((signal = s), new Promise<void>((res) => s.addEventListener("abort", () => res()))) });
    host.handle(run(1));
    host.handle({ type: "code.cancel", taskId: 2 });
    expect(signal!.aborted).toBe(false);
    host.handle({ type: "code.cancel", taskId: 1 });
    expect(signal!.aborted).toBe(true);
  });

  it("a crash inside the run reports failed with a scrubbed error and frees the host", async () => {
    const reports: BridgeToVps[] = [];
    const host = createCodingHost({ report: (m) => reports.push(m), run: async () => Promise.reject(new Error("boom with ghp_T inside")) });
    host.handle(run(1));
    await tick();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ type: "code.result", taskId: 1, status: "failed" });
    expect(JSON.stringify(reports)).not.toContain("ghp_T");
    expect(host.busy()).toBe(false);
  });

  it("non-coding messages are left to the caller", () => {
    const host = createCodingHost({ report: () => {}, run: async () => {} });
    expect(host.handle({ type: "ping" })).toBe(false);
  });
});

describe("outbox", () => {
  it("keeps the final result while the VPS is away and sends it on reconnect; progress is dropped", () => {
    const sent: BridgeToVps[] = [];
    let open = false;
    const box = createOutbox({ isOpen: () => open, send: (m) => sent.push(m) });
    box.report({ type: "code.progress", taskId: 1, agent: "alice", text: "lost" });
    box.report({ type: "code.result", taskId: 1, status: "done", summary: "ok", attempts: 1 });
    expect(sent).toEqual([]);
    open = true;
    box.flush();
    expect(sent).toEqual([{ type: "code.result", taskId: 1, status: "done", summary: "ok", attempts: 1 }]);
    box.flush();
    expect(sent).toHaveLength(1);
  });
});

describe("codingLogLine", () => {
  it("writes progress and results as one plain line for bridge.log, with tokens scrubbed", () => {
    const at = new Date("2026-12-04T12:00:00Z");
    expect(codingLogLine({ type: "code.progress", taskId: 3, agent: "alice", text: "Editing\nREADME.md" }, at)).toBe(
      "2026-12-04T12:00:00.000Z task 3 alice: Editing README.md",
    );
    const line = codingLogLine({ type: "code.result", taskId: 3, status: "failed", summary: "Push failed", attempts: 1, error: "auth ghp_abcdefghijklmnopqrstuvwxyz0123456789 bad" }, at)!;
    expect(line).toMatch(/^2026-12-04T12:00:00.000Z task 3 result failed: Push failed \| error: auth /);
    expect(line).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz0123456789");
  });
  it("ignores other messages", () => {
    expect(codingLogLine({ type: "wa.incoming", messages: [] } as unknown as BridgeToVps)).toBeNull();
  });
});
