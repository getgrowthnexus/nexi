import { describe, expect, it } from "vitest";
import type { CodeRun } from "@nexi/shared";
import { publish, type PublishDeps } from "./publish";
import type { Workspace } from "./workspace";

const repoWs: Workspace = { dir: "C:\\w\\x\\juc", kind: "repo", branch: "nexi/3-fix", baseBranch: "master", hasRemote: true };
const run = (deployTarget: CodeRun["project"]["deployTarget"], extra: Partial<CodeRun["project"]> = {}, deploy?: CodeRun["credentials"]["deploy"]): CodeRun => ({
  type: "code.run",
  taskId: 3,
  summary: "Fix the contact button",
  project: { kind: "repo", repo: "x/juc", liveUrl: "https://juc.example", deployTarget, ...extra },
  credentials: { github: { token: "ghp_T", login: "x" }, ...(deploy ? { deploy } : {}) },
});

type Call = { method: string; url: string; body?: unknown; auth?: string };

function fakeDeps(routes: (c: Call) => { status: number; body?: unknown } | undefined, gitOut: Record<string, string> = {}) {
  const calls: Call[] = [];
  const gitCalls: string[][] = [];
  const d: PublishDeps = {
    git: async (args) => (gitCalls.push(args), gitOut[args[0]!] ?? ""),
    fetch: (async (url: string, init?: RequestInit) => {
      const c: Call = { method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : undefined, auth: (init?.headers as Record<string, string>)?.authorization };
      calls.push(c);
      const r = routes(c) ?? { status: 404, body: {} };
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
    }) as typeof fetch,
    sleep: async () => {},
    now: (() => {
      let t = 0;
      return () => (t += 10_000);
    })(),
  };
  return { d, calls, gitCalls };
}

const github = (c: Call) => {
  if (c.method === "POST" && c.url.endsWith("/repos/x/juc/pulls")) return { status: 201, body: { number: 7, html_url: "https://github.com/x/juc/pull/7" } };
  if (c.method === "PUT" && c.url.endsWith("/repos/x/juc/pulls/7/merge")) return { status: 200, body: { merged: true, sha: "abc123" } };
  return undefined;
};

describe("publish", () => {
  it("commits, pushes, opens the PR on the repo's default branch and squash-merges it", async () => {
    const { d, calls, gitCalls } = fakeDeps(github, { status: " M src/a.ts" });
    const r = await publish(repoWs, run("none"), "Changed the handler.", d);
    expect(gitCalls.map((g) => g[0])).toEqual(expect.arrayContaining(["add", "commit", "push"]));
    const pr = calls.find((c) => c.method === "POST")!;
    expect(pr.body).toMatchObject({ head: "nexi/3-fix", base: "master" });
    expect(pr.auth).toBe("Bearer ghp_T");
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({ merge_method: "squash" });
    expect(r).toMatchObject({ status: "done", prUrl: "https://github.com/x/juc/pull/7" });
  });

  it("GitHub refusing the merge (405) ends failed with its message and keeps the PR link", async () => {
    const { d } = fakeDeps((c) => (c.method === "PUT" ? { status: 405, body: { message: "Required status check is expected" } } : github(c)), { status: " M a" });
    const r = await publish(repoWs, run("none"), "x", d);
    expect(r).toMatchObject({ status: "failed", prUrl: "https://github.com/x/juc/pull/7" });
    expect(r.note).toContain("Required status check is expected");
  });

  it("nothing changed: no PR, failed with a clear note", async () => {
    const { d, calls } = fakeDeps(github, { status: "" });
    const r = await publish(repoWs, run("none"), "x", d);
    expect(calls).toHaveLength(0);
    expect(r.status).toBe("failed");
    expect(r.note).toMatch(/no changes/i);
  });

  it("a vps project merges and says the deploy is the owner's", async () => {
    const { d, calls } = fakeDeps(github, { status: " M a" });
    const r = await publish(repoWs, run("vps"), "x", d);
    expect(r.status).toBe("done");
    expect(r.note).toMatch(/deploy is yours/i);
    expect(r.liveUrl).toBeUndefined();
    expect(calls.some((c) => c.url.includes("vercel") || c.url.includes("netlify"))).toBe(false);
  });

  it("Vercel: an automatic deployment for the merge commit is waited for, not triggered again", async () => {
    let polls = 0;
    const { d, calls } = fakeDeps(
      (c) => {
        if (c.url.includes("/v6/deployments")) {
          polls++;
          return { status: 200, body: { deployments: [{ uid: "dpl_1", meta: { githubCommitSha: "abc123" }, readyState: polls > 1 ? "READY" : "BUILDING", url: "juc.vercel.app" }] } };
        }
        return github(c);
      },
      { status: " M a" },
    );
    const r = await publish(repoWs, run("vercel", { deployProjectId: "prj_1" }, { kind: "vercel", token: "vtok" }), "x", d);
    expect(calls.some((c) => c.method === "POST" && c.url.includes("/v13/deployments"))).toBe(false);
    expect(r).toMatchObject({ status: "done", liveUrl: "https://juc.example" });
  });

  it("Vercel: no deployment for the commit within 3 minutes: one is triggered", async () => {
    let triggered = false;
    const { d } = fakeDeps(
      (c) => {
        if (c.method === "POST" && c.url.includes("/v13/deployments")) {
          triggered = true;
          return { status: 200, body: { id: "dpl_2", readyState: "QUEUED" } };
        }
        if (c.url.includes("/v13/deployments/dpl_2")) return { status: 200, body: { id: "dpl_2", readyState: "READY" } };
        if (c.url.includes("/v6/deployments")) return { status: 200, body: { deployments: [] } };
        return github(c);
      },
      { status: " M a" },
    );
    const r = await publish(repoWs, run("vercel", { deployProjectId: "prj_1" }, { kind: "vercel", token: "vtok" }), "x", d);
    expect(triggered).toBe(true);
    expect(r.status).toBe("done");
  });

  it("pc_git without a remote and a dirty owner copy: failed, no merge", async () => {
    const ws: Workspace = { dir: "C:\\w\\worktrees\\3", kind: "pc_git", branch: "nexi/3-fix", baseBranch: "main", hasRemote: false, ownerDir: "C:\\app" };
    const { d, gitCalls } = fakeDeps(() => undefined, { status: " M a" });
    d.git = async (args, cwd) => (gitCalls.push(args), args[0] === "status" ? (cwd === "C:\\app" ? " M owner.txt" : " M a") : "");
    const r = await publish(ws, { ...run("none"), project: { kind: "pc_git", pcPath: "C:\\app", deployTarget: "none" } }, "x", d);
    expect(r.status).toBe("failed");
    expect(r.note).toMatch(/uncommitted/);
    expect(gitCalls.some((g) => g[0] === "merge")).toBe(false);
  });

  it("pc_git without a remote and a clean owner copy: merged into the local branch", async () => {
    const ws: Workspace = { dir: "C:\\w\\worktrees\\3", kind: "pc_git", branch: "nexi/3-fix", baseBranch: "main", hasRemote: false, ownerDir: "C:\\app" };
    const { d, gitCalls } = fakeDeps(() => undefined);
    d.git = async (args, cwd) => (gitCalls.push(args), args[0] === "status" ? (cwd === "C:\\app" ? "" : " M a") : args[0] === "rev-parse" ? "main" : "");
    const r = await publish(ws, { ...run("none"), project: { kind: "pc_git", pcPath: "C:\\app", deployTarget: "none" } }, "x", d);
    expect(r.status).toBe("done");
    expect(gitCalls.some((g) => g[0] === "merge" && g.includes("nexi/3-fix"))).toBe(true);
  });

  it("pc_folder: nothing to push, done with the backup named by the runner", async () => {
    const ws: Workspace = { dir: "C:\\site", kind: "pc_folder", backupPath: "C:\\b\\site.zip", hasRemote: false };
    const { d, calls } = fakeDeps(() => undefined);
    const r = await publish(ws, { ...run("none"), project: { kind: "pc_folder", pcPath: "C:\\site", deployTarget: "none" } }, "x", d);
    expect(r.status).toBe("done");
    expect(calls).toHaveLength(0);
  });

  it("final review I4: a local merge only goes into the base branch, and a failed merge is aborted", async () => {
    const ws: Workspace = { dir: "C:/w/worktrees/3", kind: "pc_git", branch: "nexi/3-fix", baseBranch: "main", hasRemote: false, ownerDir: "C:/app" };
    const pcRun = { ...run("none"), project: { kind: "pc_git" as const, pcPath: "C:/app", deployTarget: "none" as const } };

    const other = fakeDeps(() => undefined);
    other.d.git = async (args, cwd) => (other.gitCalls.push(args), args[0] === "status" ? (cwd === "C:/app" ? "" : " M a") : args[0] === "rev-parse" ? "feature-x" : "");
    const r1 = await publish(ws, pcRun, "x", other.d);
    expect(r1.status).toBe("failed");
    expect(r1.note).toContain("feature-x");
    expect(other.gitCalls.some((g) => g[0] === "merge")).toBe(false);

    const conflict = fakeDeps(() => undefined);
    conflict.d.git = async (args, cwd) => {
      conflict.gitCalls.push(args);
      if (args[0] === "status") return cwd === "C:/app" ? "" : " M a";
      if (args[0] === "rev-parse") return "main";
      if (args[0] === "merge" && !args.includes("--abort")) throw new Error("CONFLICT in a.ts");
      return "";
    };
    const r2 = await publish(ws, pcRun, "x", conflict.d);
    expect(r2.status).toBe("failed");
    expect(conflict.gitCalls.some((g) => g[0] === "merge" && g.includes("--abort"))).toBe(true);
  });
});

