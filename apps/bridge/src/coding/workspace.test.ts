import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CodeRun } from "@nexi/shared";
import { git } from "./git";
import { prepareWorkspace, slug } from "./workspace";

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

/** A bare repo with one commit on `master`, standing in for GitHub. */
function bareRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "nexi-ws-"));
  const src = join(root, "src");
  mkdirSync(src);
  sh(src, "init", "-q", "-b", "master");
  sh(src, "config", "user.email", "t@example.com");
  sh(src, "config", "user.name", "t");
  writeFileSync(join(src, "README.md"), "hi\n");
  sh(src, "add", ".");
  sh(src, "commit", "-q", "-m", "init");
  const bare = join(root, "remote.git");
  sh(root, "clone", "-q", "--bare", src, bare);
  return bare;
}

/** Holds a file open with no sharing (like a running log or database) until kill(). */
function lockFile(path: string) {
  const ps = `$f=[System.IO.File]::Open('${path.replace(/'/g, "''")}','Open','ReadWrite','None'); Write-Output locked; Start-Sleep 120`;
  const child = spawn("powershell.exe", ["-NoProfile", "-Command", ps], { windowsHide: true });
  const ready = new Promise<void>((resolve) => child.stdout.once("data", () => resolve()));
  return Object.assign(child, { ready });
}

const zipEntries = (zip: string) =>
  execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-t", "-f", zip], { encoding: "utf8" })
    .split(/\r?\n/)
    .map((l) => l.replace(/^\.\//, "").replace(/\/$/, ""))
    .filter(Boolean);

const repoRun =(taskId: number, token = "ghp_SECRET"): CodeRun => ({
  type: "code.run",
  taskId,
  summary: "Fix the contact button!",
  project: { kind: "repo", repo: "getgrowthnexus/juc", deployTarget: "vps" },
  credentials: { github: { token, login: "getgrowthnexus" } },
});

describe("slug", () => {
  it("keeps at most 40 lowercase letters, digits and dashes", () => {
    expect(slug("Fix the Contact-Button!! on /about page, and the footer links too please")).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(slug("Fix the contact button!")).toBe("fix-the-contact-button");
    expect(slug("!!!")).toBe("task");
  });
});

describe("prepareWorkspace", () => {
  it("a repo task clones once, branches from the real default branch (master), and fetches next time", async () => {
    const remote = bareRepo();
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const dirs = { work, backups: join(work, "backups"), remoteUrl: () => remote };
    const ws = await prepareWorkspace(repoRun(4), dirs);
    expect(ws).toMatchObject({ kind: "repo", branch: "nexi/4-fix-the-contact-button", baseBranch: "master", hasRemote: true });
    expect(ws.dir).toBe(join(work, "getgrowthnexus", "juc"));
    expect(sh(ws.dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("nexi/4-fix-the-contact-button");
    const again = await prepareWorkspace(repoRun(5), dirs);
    expect(again.dir).toBe(ws.dir);
    expect(sh(again.dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("nexi/5-fix-the-contact-button");
  });

  it("a pc_git task uses a worktree and leaves the owner's working copy and branch untouched", async () => {
    const remote = bareRepo();
    const owner = mkdtempSync(join(tmpdir(), "nexi-owner-"));
    sh(owner, "clone", "-q", remote, "app");
    const appDir = join(owner, "app");
    writeFileSync(join(appDir, "draft.txt"), "owner's unsaved work\n");
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const run: CodeRun = { type: "code.run", taskId: 6, summary: "Tidy", project: { kind: "pc_git", pcPath: appDir, deployTarget: "none" }, credentials: {} };
    const ws = await prepareWorkspace(run, { work, backups: join(work, "b") });
    expect(ws.dir).not.toBe(appDir);
    expect(ws).toMatchObject({ kind: "pc_git", branch: "nexi/6-tidy", baseBranch: "master", hasRemote: false });
    expect(sh(appDir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("master");
    expect(existsSync(join(appDir, "draft.txt"))).toBe(true);
    expect(sh(ws.dir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("nexi/6-tidy");
  });

  it.skipIf(process.platform !== "win32")("a pc_folder task writes a zip backup before anything else", async () => {
    const folder = mkdtempSync(join(tmpdir(), "nexi-folder-"));
    writeFileSync(join(folder, "index.html"), "<h1>hi</h1>");
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const backups = join(work, "backups");
    const run: CodeRun = { type: "code.run", taskId: 7, summary: "Edit", project: { kind: "pc_folder", pcPath: folder, deployTarget: "none" }, credentials: {} };
    const ws = await prepareWorkspace(run, { work, backups }, new Date("2026-11-28T09:05:03"));
    expect(ws.dir).toBe(folder);
    expect(ws.backupPath).toMatch(/nexi-folder-.*-20261128-090503\.zip$/);
    expect(existsSync(ws.backupPath!)).toBe(true);
    expect(readdirSync(backups)).toHaveLength(1);
  }, 60_000);

  it("handoff 2026-12-04: a pc_folder that is a git repo is worked on like pc_git (worktree, no zip)", async () => {
    const remote = bareRepo();
    const owner = mkdtempSync(join(tmpdir(), "nexi-owner-"));
    sh(owner, "clone", "-q", remote, "app");
    const appDir = join(owner, "app");
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const backups = join(work, "backups");
    const run: CodeRun = { type: "code.run", taskId: 21, summary: "Pause switch", project: { kind: "pc_folder", pcPath: appDir, deployTarget: "vps" }, credentials: {} };
    const ws = await prepareWorkspace(run, { work, backups });
    expect(ws).toMatchObject({ kind: "pc_git", branch: "nexi/21-pause-switch", ownerDir: appDir });
    expect(ws.dir).not.toBe(appDir);
    expect(ws.backupPath).toBeUndefined();
    expect(existsSync(backups)).toBe(false);
    expect(sh(appDir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("master");
  });

  it.skipIf(process.platform !== "win32")("handoff 2026-12-04: a locked file is left out of the zip and named, the rest is backed up", async () => {
    const folder = mkdtempSync(join(tmpdir(), "nexi-folder-"));
    writeFileSync(join(folder, "index.html"), "<h1>hi</h1>");
    mkdirSync(join(folder, "logs"));
    writeFileSync(join(folder, "logs", "app.log"), "busy");
    writeFileSync(join(folder, "zz-after.txt"), "after the locked file");
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const run: CodeRun = { type: "code.run", taskId: 22, summary: "Edit", project: { kind: "pc_folder", pcPath: folder, deployTarget: "none" }, credentials: {} };
    const locker = lockFile(join(folder, "logs", "app.log"));
    await locker.ready;
    try {
      const ws = await prepareWorkspace(run, { work, backups: join(work, "backups") });
      expect(existsSync(ws.backupPath!)).toBe(true);
      const entries = zipEntries(ws.backupPath!);
      expect(entries).toEqual(expect.arrayContaining(["index.html", "zz-after.txt"]));
      expect(entries).not.toContain("logs/app.log");
      expect(ws.backupSkipped).toEqual(["logs/app.log"]);
    } finally {
      locker.kill();
    }
  }, 60_000);

  it.skipIf(process.platform !== "win32")("handoff 2026-12-04: rebuildable folders (node_modules, .next) stay out of the zip", async () => {
    const folder = mkdtempSync(join(tmpdir(), "nexi-folder-"));
    writeFileSync(join(folder, "index.html"), "<h1>hi</h1>");
    for (const d of ["node_modules", ".next"]) {
      mkdirSync(join(folder, d));
      writeFileSync(join(folder, d, "big.js"), "x");
    }
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const run: CodeRun = { type: "code.run", taskId: 23, summary: "Edit", project: { kind: "pc_folder", pcPath: folder, deployTarget: "none" }, credentials: {} };
    const ws = await prepareWorkspace(run, { work, backups: join(work, "backups") });
    const entries = zipEntries(ws.backupPath!);
    expect(entries).toContain("index.html");
    expect(entries.some((e) => e.includes("node_modules") || e.includes(".next"))).toBe(false);
    expect(ws.backupSkipped).toBeUndefined();
  }, 60_000);

  it.skipIf(process.platform !== "win32")("handoff 2026-12-04: a folder that cannot be zipped fails with the reason", async () => {
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const missing = join(work, "no-such-folder");
    const run: CodeRun = { type: "code.run", taskId: 24, summary: "Edit", project: { kind: "pc_folder", pcPath: missing, deployTarget: "none" }, credentials: {} };
    const err = await prepareWorkspace(run, { work, backups: join(work, "backups") }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/^Backup failed: .*no-such-folder/);
  }, 60_000);

  it("a failing clone never shows the token in the error", async () => {
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const err = await prepareWorkspace(repoRun(8, "ghp_SECRET"), { work, backups: work, remoteUrl: () => "https://x-access-token:ghp_SECRET@127.0.0.1:9/none.git" }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String((err as Error).message)).not.toContain("ghp_SECRET");
  });

  it("git passes the token as a header through git's env config, never on the command line", async () => {
    const calls: { args: string[]; env: Record<string, string> }[] = [];
    await git(["status"], { cwd: tmpdir(), token: "ghp_X" }, async (args, env) => (calls.push({ args, env }), ""));
    const b64 = Buffer.from("x-access-token:ghp_X").toString("base64");
    expect(calls[0]!.args.join(" ")).not.toContain("ghp_X");
    expect(calls[0]!.args.join(" ")).not.toContain(b64);
    expect(calls[0]!.env).toMatchObject({ GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.extraheader", GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${b64}` });
  });

  it("final review I3: a pc_git task with a remote branches from the remote default branch, not the owner's current branch", async () => {
    const remote = bareRepo();
    const owner = mkdtempSync(join(tmpdir(), "nexi-owner-"));
    sh(owner, "clone", "-q", remote, "app");
    const appDir = join(owner, "app");
    sh(appDir, "checkout", "-q", "-b", "my-feature");
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const run: CodeRun = { type: "code.run", taskId: 9, summary: "Tidy", project: { kind: "pc_git", pcPath: appDir, deployTarget: "none" }, credentials: {} };
    const ws = await prepareWorkspace(run, { work, backups: join(work, "b") });
    expect(ws.baseBranch).toBe("master");
    expect(sh(ws.dir, "merge-base", "--is-ancestor", "origin/master", "HEAD") === "").toBe(true);
    expect(sh(appDir, "rev-parse", "--abbrev-ref", "HEAD")).toBe("my-feature");
  });

  it("final review I3: a pc_git folder on a detached HEAD without a remote is refused", async () => {
    const owner = mkdtempSync(join(tmpdir(), "nexi-owner-"));
    sh(owner, "init", "-q", "-b", "trunk");
    sh(owner, "config", "user.email", "t@example.com");
    sh(owner, "config", "user.name", "t");
    writeFileSync(join(owner, "a.txt"), "a");
    sh(owner, "add", ".");
    sh(owner, "commit", "-q", "-m", "a");
    sh(owner, "checkout", "-q", "--detach");
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const run: CodeRun = { type: "code.run", taskId: 10, summary: "x", project: { kind: "pc_git", pcPath: owner, deployTarget: "none" }, credentials: {} };
    await expect(prepareWorkspace(run, { work, backups: work })).rejects.toThrow(/branch/i);
  });

  it("final review I5: leftovers from a failed task never reach the next task's branch", async () => {
    const remote = bareRepo();
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const dirs = { work, backups: join(work, "backups"), remoteUrl: () => remote };
    const first = await prepareWorkspace(repoRun(11), dirs);
    writeFileSync(join(first.dir, "half-done.ts"), "x");
    writeFileSync(join(first.dir, "README.md"), "changed");
    const next = await prepareWorkspace(repoRun(12), dirs);
    expect(sh(next.dir, "status", "--porcelain")).toBe("");
    expect(existsSync(join(next.dir, "half-done.ts"))).toBe(false);
    // Kept, not thrown away: the stash holds the old work.
    expect(sh(next.dir, "stash", "list")).toContain("nexi leftover");
  });

  it("final review I5: a pc_git task retried after a pause reuses its worktree", async () => {
    const remote = bareRepo();
    const owner = mkdtempSync(join(tmpdir(), "nexi-owner-"));
    sh(owner, "clone", "-q", remote, "app");
    const appDir = join(owner, "app");
    const work = mkdtempSync(join(tmpdir(), "nexi-work-"));
    const run: CodeRun = { type: "code.run", taskId: 13, summary: "Tidy", project: { kind: "pc_git", pcPath: appDir, deployTarget: "none" }, credentials: {} };
    const a = await prepareWorkspace(run, { work, backups: work });
    const b = await prepareWorkspace(run, { work, backups: work });
    expect(b.dir).toBe(a.dir);
  });
});

