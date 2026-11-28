import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import type { CodeRun } from "@nexi/shared";
import { git } from "./git";

export type Workspace = {
  /** Folder the agents work in. */
  dir: string;
  kind: CodeRun["project"]["kind"];
  branch?: string;
  baseBranch?: string;
  /** Zip made before a pc_folder task (the only undo for a folder without git). */
  backupPath?: string;
  /** True when the work can be pushed to GitHub and merged through a PR. */
  hasRemote: boolean;
  /** pc_git: the owner's own folder (the worktree lives elsewhere). */
  ownerDir?: string;
};

export type WorkspaceDirs = {
  work: string;
  backups: string;
  /** Tests point this at a local bare repo instead of GitHub. */
  remoteUrl?: (repo: string) => string;
};

export function slug(summary: string): string {
  const s = summary
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return s || "task";
}

const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

/** origin's default branch (main, master, ...), from the remote HEAD. */
async function defaultBranch(dir: string, token?: string): Promise<string> {
  const out = await git(["ls-remote", "--symref", "origin", "HEAD"], { cwd: dir, token });
  const m = /ref: refs\/heads\/(\S+)\s+HEAD/.exec(out);
  if (!m) throw new Error("Could not find the repository's default branch");
  return m[1]!;
}

/** A local repo without a remote: main or master when they exist, else the current branch (never a detached HEAD). */
async function localDefaultBranch(dir: string): Promise<string> {
  for (const b of ["main", "master"]) {
    if (await git(["rev-parse", "--verify", "--quiet", `refs/heads/${b}`], { cwd: dir }).then(() => true, () => false)) return b;
  }
  const current = await git(["rev-parse", "--abbrev-ref", "HEAD"], { cwd: dir });
  if (current === "HEAD") throw new Error("This folder is not on a branch (detached HEAD). Check out a branch first.");
  return current;
}

/** Work left in a reused folder by a failed task is put in a stash (kept, never thrown away). */
async function stashLeftovers(dir: string, taskId: number): Promise<void> {
  if ((await git(["status", "--porcelain"], { cwd: dir })).trim()) {
    await git(["stash", "push", "--include-untracked", "--quiet", "-m", `nexi leftover before task ${taskId}`], { cwd: dir });
  }
}

function zipFolder(src: string, dest: string): Promise<void> {
  // Literal paths go in as arguments to a fixed script, never spliced into the command text.
  const script = "param($s, $d) Compress-Archive -Path (Join-Path $s '*') -DestinationPath $d -CompressionLevel Fastest";
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `& { ${script} } -s '${src.replace(/'/g, "''")}' -d '${dest.replace(/'/g, "''")}'`],
      { windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      (err, _out, stderr) => (err ? reject(new Error(`Backup failed: ${String(stderr || err.message).trim()}`)) : resolve()),
    );
  });
}

/**
 * Gets a safe place to work before any agent runs. Repo: a clone under the work folder on a new branch
 * from the real default branch. PC git folder: a git worktree on a new branch, so the owner's own copy
 * and branch are untouched. PC folder without git: a zip backup first, then work in place.
 */
export async function prepareWorkspace(run: CodeRun, dirs: WorkspaceDirs, now = new Date()): Promise<Workspace> {
  const branch = `nexi/${run.taskId}-${slug(run.summary)}`;
  const { project } = run;
  const token = run.credentials.github?.token;

  if (project.kind === "repo") {
    if (!project.repo) throw new Error("This project has no GitHub repo saved");
    const [owner, name] = project.repo.split("/");
    const dir = join(dirs.work, owner!, name!);
    const url = dirs.remoteUrl ? dirs.remoteUrl(project.repo) : `https://github.com/${project.repo}.git`;
    if (!existsSync(join(dir, ".git"))) {
      mkdirSync(join(dirs.work, owner!), { recursive: true });
      await git(["clone", "--quiet", url, dir], { cwd: dirs.work, token });
    } else {
      await git(["fetch", "--quiet", "--prune", "origin"], { cwd: dir, token });
      await stashLeftovers(dir, run.taskId);
    }
    const base = await defaultBranch(dir, token);
    await git(["checkout", "--quiet", "-B", branch, `origin/${base}`], { cwd: dir });
    return { dir, kind: "repo", branch, baseBranch: base, hasRemote: true };
  }

  if (project.kind === "pc_git") {
    if (!project.pcPath) throw new Error("This project has no PC folder saved");
    const ownerDir = project.pcPath;
    const remote = await git(["remote", "get-url", "origin"], { cwd: ownerDir }).catch(() => "");
    // With a remote: branch from the remote's default branch, not whatever the owner has checked out.
    let base: string;
    let startPoint: string;
    if (remote) {
      await git(["fetch", "--quiet", "origin"], { cwd: ownerDir, token });
      base = await defaultBranch(ownerDir, token);
      startPoint = `origin/${base}`;
    } else {
      base = await localDefaultBranch(ownerDir);
      startPoint = base;
    }
    const dir = join(dirs.work, "worktrees", String(run.taskId));
    mkdirSync(join(dirs.work, "worktrees"), { recursive: true });
    if (existsSync(join(dir, ".git"))) {
      // Retried task (after a usage-limit pause): keep its worktree and branch.
      await git(["checkout", "--quiet", branch], { cwd: dir });
    } else {
      await git(["worktree", "add", "--quiet", "-B", branch, dir, startPoint], { cwd: ownerDir });
    }
    return { dir, kind: "pc_git", branch, baseBranch: base, hasRemote: /github\.com[:/]/i.test(remote), ownerDir };
  }

  if (!project.pcPath) throw new Error("This project has no PC folder saved");
  mkdirSync(dirs.backups, { recursive: true });
  const backupPath = join(dirs.backups, `${basename(project.pcPath)}-${stamp(now)}.zip`);
  await zipFolder(project.pcPath, backupPath);
  if (!existsSync(backupPath)) throw new Error("Backup failed: no zip was written");
  return { dir: project.pcPath, kind: "pc_folder", backupPath, hasRemote: false };
}
