import { execFileSync } from "node:child_process";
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

const repoRun = (taskId: number, token = "ghp_SECRET"): CodeRun => ({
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
});
