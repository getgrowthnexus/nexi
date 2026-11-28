import type { CodeRun } from "@nexi/shared";
import type { Workspace } from "./workspace";

export type PublishResult = { status: "done" | "done_with_problem" | "failed"; prUrl?: string; liveUrl?: string; note: string };

export type PublishDeps = {
  /** git in a folder; token only for push/fetch. */
  git: (args: string[], cwd: string, token?: string) => Promise<string>;
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

const AUTO_DEPLOY_WAIT_MS = 3 * 60 * 1000;
const DEPLOY_READY_WAIT_MS = 15 * 60 * 1000;
const POLL_MS = 10_000;

const api = {
  github: () => process.env.GITHUB_API_URL ?? "https://api.github.com",
  vercel: () => process.env.VERCEL_API_URL ?? "https://api.vercel.com",
  netlify: () => process.env.NETLIFY_API_URL ?? "https://api.netlify.com",
};

async function call(d: PublishDeps, method: string, url: string, token: string, body?: unknown) {
  const res = await d.fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, accept: "application/json", "content-type": "application/json", "user-agent": "nexi-bridge" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json };
}

/** owner/name from a GitHub remote URL (https or ssh). */
export function repoFromRemote(url: string): string | null {
  const m = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

type Deploy = { state: "ready" | "error" | "building"; id: string };

async function findVercel(d: PublishDeps, run: CodeRun, token: string, sha: string): Promise<Deploy | null> {
  const r = await call(d, "GET", `${api.vercel()}/v6/deployments?projectId=${encodeURIComponent(run.project.deployProjectId!)}&limit=20`, token);
  const list = (r.json.deployments as { uid: string; readyState?: string; state?: string; meta?: { githubCommitSha?: string } }[] | undefined) ?? [];
  const hit = list.find((x) => x.meta?.githubCommitSha === sha);
  if (!hit) return null;
  const s = String(hit.readyState ?? hit.state ?? "");
  return { id: hit.uid, state: s === "READY" ? "ready" : s === "ERROR" || s === "CANCELED" ? "error" : "building" };
}

async function findNetlify(d: PublishDeps, run: CodeRun, token: string, sha: string): Promise<Deploy | null> {
  const r = await call(d, "GET", `${api.netlify()}/api/v1/sites/${encodeURIComponent(run.project.deployProjectId!)}/deploys?per_page=20`, token);
  const list = (Array.isArray(r.json) ? r.json : ((r.json as { deploys?: unknown[] }).deploys ?? [])) as { id: string; state: string; commit_ref?: string }[];
  const hit = list.find((x) => x.commit_ref === sha);
  if (!hit) return null;
  return { id: hit.id, state: hit.state === "ready" ? "ready" : hit.state === "error" ? "error" : "building" };
}

async function deployState(d: PublishDeps, kind: "vercel" | "netlify", id: string, token: string): Promise<Deploy["state"]> {
  if (kind === "vercel") {
    const r = await call(d, "GET", `${api.vercel()}/v13/deployments/${id}`, token);
    const s = String(r.json.readyState ?? r.json.status ?? "");
    return s === "READY" ? "ready" : s === "ERROR" || s === "CANCELED" ? "error" : "building";
  }
  const r = await call(d, "GET", `${api.netlify()}/api/v1/deploys/${id}`, token);
  return r.json.state === "ready" ? "ready" : r.json.state === "error" ? "error" : "building";
}

/** After a merge: wait for the provider's own deployment of the commit, or start one, then wait until it is live. */
async function deploy(d: PublishDeps, run: CodeRun, repo: string, base: string, sha: string): Promise<{ ok: boolean; note: string }> {
  const target = run.project.deployTarget;
  if (target !== "vercel" && target !== "netlify") return { ok: true, note: "" };
  const cred = run.credentials.deploy;
  if (!cred || cred.kind !== target || !run.project.deployProjectId) {
    return { ok: true, note: `Merged. I could not watch the ${target} deploy: no ${target} account or project id is saved for this project.` };
  }
  const find = target === "vercel" ? findVercel : findNetlify;
  const start = d.now();
  let found: Deploy | null = null;
  let triggered = false;
  while (!found && d.now() - start < AUTO_DEPLOY_WAIT_MS) {
    found = await find(d, run, cred.token, sha);
    if (!found) await d.sleep(POLL_MS);
  }
  if (!found) {
    triggered = true;
    // Not connected to GitHub (or not for this branch): start the deploy ourselves.
    if (target === "vercel") {
      const [org, name] = repo.split("/");
      const r = await call(d, "POST", `${api.vercel()}/v13/deployments`, cred.token, {
        name: run.project.deployProjectId,
        project: run.project.deployProjectId,
        target: "production",
        gitSource: { type: "github", org, repo: name, ref: base },
      });
      if (!r.ok) return { ok: false, note: `Merged, but Vercel refused the deploy: ${String(r.json.error ? (r.json.error as { message?: string }).message : r.status)}` };
      found = { id: String(r.json.id), state: "building" };
    } else {
      const r = await call(d, "POST", `${api.netlify()}/api/v1/sites/${encodeURIComponent(run.project.deployProjectId)}/builds`, cred.token, {});
      if (!r.ok) return { ok: false, note: `Merged, but Netlify refused the deploy (${r.status}).` };
      found = { id: String(r.json.deploy_id ?? r.json.id), state: "building" };
    }
  }
  const waitStart = d.now();
  let state = found.state;
  while (state === "building" && d.now() - waitStart < DEPLOY_READY_WAIT_MS) {
    await d.sleep(POLL_MS);
    state = triggered ? await deployState(d, target, found.id, cred.token) : ((await find(d, run, cred.token, sha))?.state ?? "building");
  }
  if (state === "ready") return { ok: true, note: `Merged and deployed on ${target}.` };
  if (state === "error") return { ok: false, note: `Merged, but the ${target} deploy failed. Check it on ${target}.` };
  return { ok: false, note: `Merged, but the ${target} deploy was still not live after 15 minutes.` };
}

/**
 * Gets Iqra-approved work out: commit, push, PR, squash-merge (GitHub), or a local merge (PC git without
 * a remote), then the deploy step. VPS projects are merged only; their deploy is the owner's.
 */
export async function publish(ws: Workspace, run: CodeRun, aliceSummary: string, d: PublishDeps): Promise<PublishResult> {
  if (ws.kind === "pc_folder") {
    return { status: "done", note: `Changed in place. Backup from before the change: ${ws.backupPath ?? "none"}` };
  }
  const changed = await d.git(["status", "--porcelain"], ws.dir);
  if (!changed.trim()) return { status: "failed", note: "Alice made no changes, so there is nothing to merge." };
  const title = `nexi: ${run.summary}`.slice(0, 120);
  await d.git(["add", "-A"], ws.dir);
  await d.git(["commit", "--quiet", "-m", title, "-m", aliceSummary.slice(0, 2000)], ws.dir);

  if (!ws.hasRemote) {
    const ownerDir = ws.ownerDir!;
    if ((await d.git(["status", "--porcelain"], ownerDir)).trim()) {
      return { status: "failed", note: `Your copy in ${ownerDir} has uncommitted changes, so I did not merge. The work is on branch ${ws.branch}.` };
    }
    const current = await d.git(["rev-parse", "--abbrev-ref", "HEAD"], ownerDir);
    if (current !== ws.baseBranch) {
      return { status: "failed", note: `Your copy in ${ownerDir} is on ${current}, not ${ws.baseBranch}, so I did not merge. The work is on branch ${ws.branch}.` };
    }
    try {
      await d.git(["merge", "--no-ff", "--quiet", "-m", title, ws.branch!], ownerDir);
    } catch (err) {
      await d.git(["merge", "--abort"], ownerDir).catch(() => {});
      return { status: "failed", note: `The merge into ${ws.baseBranch} had conflicts, so I undid it. The work is on branch ${ws.branch}. (${err instanceof Error ? err.message.slice(0, 200) : ""})` };
    }
    return { status: "done", note: `Merged into ${ws.baseBranch} in ${ownerDir}.` };
  }

  const gh = run.credentials.github;
  if (!gh) return { status: "failed", note: `No GitHub account is saved for this project. The work is committed on branch ${ws.branch}.` };
  const repo = ws.kind === "repo" ? run.project.repo! : repoFromRemote(await d.git(["remote", "get-url", "origin"], ws.ownerDir ?? ws.dir));
  if (!repo) return { status: "failed", note: "Could not read the GitHub repo from the folder's remote." };

  await d.git(["push", "--quiet", "origin", ws.branch!], ws.dir, gh.token);
  const pr = await call(d, "POST", `${api.github()}/repos/${repo}/pulls`, gh.token, {
    title,
    head: ws.branch,
    base: ws.baseBranch,
    body: `${aliceSummary}\n\nChecked by Iqra (tests, build, diff, page). Opened by Nexi.`,
  });
  if (!pr.ok) return { status: "failed", note: `GitHub did not open the pull request: ${String(pr.json.message ?? pr.status)}` };
  const prUrl = String(pr.json.html_url);
  const merge = await call(d, "PUT", `${api.github()}/repos/${repo}/pulls/${pr.json.number}/merge`, gh.token, { merge_method: "squash", commit_title: title });
  if (!merge.ok) return { status: "failed", prUrl, note: `GitHub did not merge the pull request: ${String(merge.json.message ?? merge.status)}` };
  const sha = String(merge.json.sha ?? "");
  const pull = ws.kind === "pc_git" ? ` Pull it into your own copy (git pull in ${ws.ownerDir}).` : "";

  const target = run.project.deployTarget;
  if (target === "vps") return { status: "done", prUrl, note: `Merged. Deploy is yours (this project runs on the VPS).${pull}` };
  if (target === "none") return { status: "done", prUrl, note: `Merged.${pull}` };
  const dep = await deploy(d, run, repo, ws.baseBranch!, sha);
  return {
    status: dep.ok ? "done" : "done_with_problem",
    prUrl,
    ...(dep.ok && run.project.liveUrl ? { liveUrl: run.project.liveUrl } : {}),
    note: `${dep.note}${pull}`,
  };
}
