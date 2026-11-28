import { describe, expect, it } from "vitest";
import type { BridgeToVps, CodeRun } from "@nexi/shared";
import { CodingLimitError } from "./run-claude";
import { runCodingTask, type TaskDeps } from "./task-runner";
import type { Workspace } from "./workspace";

const run: CodeRun = {
  type: "code.run",
  taskId: 3,
  summary: "Fix the contact button",
  project: { kind: "repo", repo: "x/juc", liveUrl: "https://juc.example", deployTarget: "vps" },
  credentials: { github: { token: "ghp_T", login: "x" } },
};
const ws: Workspace = { dir: "C:\\w\\x\\juc", kind: "repo", branch: "nexi/3-fix", baseBranch: "main", hasRemote: true };

function deps(iqraPasses: boolean[], opts: { alice?: string; limit?: boolean; publish?: Awaited<ReturnType<TaskDeps["publish"]>> } = {}) {
  const reports: BridgeToVps[] = [];
  const calls: string[] = [];
  let iqraRound = 0;
  const d: TaskDeps = {
    prepare: async () => ws,
    claude: async (o) => {
      calls.push(o.role);
      if (opts.limit) throw new CodingLimitError(new Date("2026-11-28T17:00:00Z"));
      if (o.role === "alice") return { text: opts.alice ?? "Changed the button handler." };
      const pass = iqraPasses[Math.min(iqraRound++, iqraPasses.length - 1)]!;
      return { text: "checked", data: { pass, checks: [{ name: "tests", ok: pass, note: "" }], problems: pass ? [] : ["button test fails"] } };
    },
    publish: async () => opts.publish ?? { status: "done", prUrl: "https://github.com/x/juc/pull/1", note: "Merged. Deploy is yours." },
    liveCheck: async () => ({ pass: true, checks: [], problems: [] }),
    report: (m) => reports.push(m),
    signal: new AbortController().signal,
  };
  return { d, reports, calls, result: () => reports.find((r) => r.type === "code.result") as Extract<BridgeToVps, { type: "code.result" }> };
}

describe("runCodingTask", () => {
  it("Iqra passes: publish once, done, one attempt", async () => {
    const t = deps([true]);
    await runCodingTask(run, t.d);
    expect(t.calls).toEqual(["alice", "iqra"]);
    expect(t.result()).toMatchObject({ status: "done", attempts: 1, prUrl: "https://github.com/x/juc/pull/1", branch: "nexi/3-fix" });
    expect(t.reports.some((r) => r.type === "code.progress")).toBe(true);
  });

  it("Iqra fails twice then passes: 3 attempts, done; Alice sees Iqra's problems", async () => {
    const t = deps([false, false, true]);
    const prompts: string[] = [];
    const claude = t.d.claude;
    t.d.claude = async (o) => (o.role === "alice" && prompts.push(o.prompt), claude(o));
    await runCodingTask(run, t.d);
    expect(t.calls).toEqual(["alice", "iqra", "alice", "iqra", "alice", "iqra"]);
    expect(prompts[1]).toContain("button test fails");
    expect(t.result()).toMatchObject({ status: "done", attempts: 3 });
  });

  it("Iqra fails three times: failed, nothing published", async () => {
    const t = deps([false, false, false]);
    let published = false;
    t.d.publish = async () => ((published = true), { status: "done", note: "" });
    await runCodingTask(run, t.d);
    expect(published).toBe(false);
    expect(t.result()).toMatchObject({ status: "failed", attempts: 3 });
    expect(t.result().summary).toContain("button test fails");
  });

  it("NEEDS_OK from Alice ends the task as needs_ok without Iqra or publishing", async () => {
    const t = deps([true], { alice: "NEEDS_OK: the old images folder must be deleted" });
    await runCodingTask(run, t.d);
    expect(t.calls).toEqual(["alice"]);
    expect(t.result()).toMatchObject({ status: "needs_ok" });
    expect(t.result().summary).toContain("old images folder");
  });

  it("a usage limit reports status limit with resetAt", async () => {
    const t = deps([true], { limit: true });
    await runCodingTask(run, t.d);
    expect(t.result()).toMatchObject({ status: "limit", resetAt: "2026-11-28T17:00:00.000Z" });
  });

  it("cancel aborts and reports failed 'Cancelled by you'", async () => {
    const t = deps([true]);
    const ac = new AbortController();
    t.d.signal = ac.signal;
    t.d.claude = async () => {
      ac.abort();
      throw new Error("aborted");
    };
    await runCodingTask(run, t.d);
    expect(t.result()).toMatchObject({ status: "failed", error: "Cancelled by you" });
  });

  it("a live check that fails after publishing ends done_with_problem", async () => {
    const t = deps([true]);
    t.d.liveCheck = async () => ({ pass: false, checks: [], problems: ["page shows 500"] });
    t.d.publish = async () => ({ status: "done", prUrl: "p", liveUrl: "https://juc.example", note: "Deployed." });
    await runCodingTask(run, t.d);
    expect(t.result()).toMatchObject({ status: "done_with_problem" });
    expect(t.result().summary).toContain("page shows 500");
  });

  it("an error never carries the token to the VPS", async () => {
    const t = deps([true]);
    t.d.prepare = async () => {
      throw new Error("clone failed for https://x-access-token:ghp_T@github.com");
    };
    await runCodingTask(run, t.d);
    expect(JSON.stringify(t.reports)).not.toContain("ghp_T");
    expect(t.result()).toMatchObject({ status: "failed" });
  });

  it("final review I6: once merged, a crashing live check, a usage limit or a cancel still reports the merge", async () => {
    for (const failure of ["crash", "limit", "cancel"] as const) {
      const t = deps([true]);
      const ac = new AbortController();
      t.d.signal = ac.signal;
      t.d.publish = async () => ({ status: "done", prUrl: "https://github.com/x/juc/pull/5", liveUrl: "https://juc.example", note: "Merged and deployed." });
      t.d.liveCheck = async () => {
        if (failure === "limit") throw new CodingLimitError(new Date("2026-11-28T17:00:00Z"));
        if (failure === "cancel") ac.abort();
        throw new Error("live check crashed");
      };
      await runCodingTask(run, t.d);
      const r = t.result();
      expect(r.status, failure).toBe("done_with_problem");
      expect(r.prUrl, failure).toBe("https://github.com/x/juc/pull/5");
      expect(r.summary, failure).not.toContain("Nothing was merged");
    }
  });
});

