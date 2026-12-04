import { execFile } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync } from "node:fs";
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
  /** Files left out of the backup because a running program held them open. */
  backupSkipped?: string[];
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

/** Folders a build or install recreates; leaving them out keeps the zip small and fast. */
const REBUILDABLE = ["node_modules", ".next", ".next-e2e", ".turbo", ".cache", ".parcel-cache", ".vercel", ".netlify"];

const TAR = () => join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");

function runTar(args: string[]): Promise<{ out: string; err: string; failed: boolean }> {
  return new Promise((resolve) => {
    execFile(TAR(), args, { windowsHide: true, maxBuffer: 256 * 1024 * 1024 }, (err, out, stderr) =>
      resolve({ out: String(out), err: String(stderr).trim(), failed: !!err }),
    );
  });
}

/** Every file to back up (rebuildable folders left out), split into readable ones and ones a program holds open. */
function scanFolder(root: string): { readable: number; locked: string[] } {
  let readable = 0;
  const locked: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (REBUILDABLE.includes(e.name) || e.isSymbolicLink()) continue;
      const path = join(dir, e.name);
      const relPath = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path, relPath);
      else if (e.isFile()) {
        try {
          closeSync(openSync(path, "r"));
          readable++;
        } catch {
          locked.push(relPath);
        }
      }
    }
  };
  walk(root, "");
  return { readable, locked };
}

/**
 * Zips a folder with Windows' own tar.exe. Compress-Archive exits 0 and writes nothing when one file is
 * locked, and tar's zip writer drops every file after a locked one, so files a running program holds
 * open (a log, a database) are found first, left out and named. The zip is then listed and must hold
 * every other file; anything less fails the backup.
 */
async function zipFolder(src: string, dest: string): Promise<{ skipped: string[] }> {
  if (!existsSync(src)) throw new Error(`Backup failed: folder not found: ${src}`);
  const { readable, locked } = scanFolder(src);
  const pattern = (rel: string) => "./" + rel.replace(/[[\]*?\\]/g, "\\$&");
  const exclude = [...REBUILDABLE, ...locked.map(pattern)].flatMap((p) => ["--exclude", p]);
  const made = await runTar(["-a", "-c", "-f", dest, ...exclude, "-C", src, "."]);
  if (made.failed || !existsSync(dest)) throw new Error(`Backup failed: ${made.err.replace(/^tar(\.exe)?:\s*/gim, "") || "no zip was written"}`);
  const listed = await runTar(["-t", "-f", dest]);
  const files = listed.out.split(/\r?\n/).filter((l) => l && !l.endsWith("/")).length;
  if (listed.failed || files < readable) {
    throw new Error(`Backup failed: the zip holds ${files} of ${readable} files (a file may have been locked while zipping)`);
  }
  return { skipped: locked };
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

  // A folder saved as pc_folder from chat may still be a git repo: a worktree is a safer snapshot than a zip.
  if (project.kind === "pc_git" || (project.kind === "pc_folder" && project.pcPath && existsSync(join(project.pcPath, ".git")))) {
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
  const { skipped } = await zipFolder(project.pcPath, backupPath);
  return { dir: project.pcPath, kind: "pc_folder", backupPath, ...(skipped.length ? { backupSkipped: skipped } : {}), hasRemote: false };
}
