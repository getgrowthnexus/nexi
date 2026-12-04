import { scrubSecrets, type BridgeToVps, type CodeRun } from "@nexi/shared";
import { z } from "zod";
import { CodingLimitError, type Role } from "./run-claude";
import type { PublishResult } from "./publish";
import type { Workspace } from "./workspace";

export const IqraReport = z.object({
  pass: z.boolean(),
  checks: z.array(z.object({ name: z.string(), ok: z.boolean(), note: z.string() })),
  problems: z.array(z.string()),
});
export type IqraReport = z.infer<typeof IqraReport>;

/** Iqra may send Alice back this many times before the task fails. */
export const FIX_ROUNDS = 2;

type ClaudeCall = (o: { role: Role; cwd: string; prompt: string; schema?: typeof IqraReport; onStep: (t: string) => void; signal: AbortSignal }) => Promise<{
  text: string;
  data?: unknown;
}>;

export type TaskDeps = {
  prepare: (run: CodeRun) => Promise<Workspace>;
  claude: ClaudeCall;
  publish: (ws: Workspace, run: CodeRun, aliceSummary: string) => Promise<PublishResult>;
  /** Iqra's short look at the live site after a deploy. */
  liveCheck: (url: string, run: CodeRun, ws: Workspace) => Promise<IqraReport>;
  report: (m: BridgeToVps) => void;
  signal: AbortSignal;
};

/**
 * One coding task on the PC: workspace, Alice, Iqra (up to 2 fix rounds), publish, live check.
 * Sends progress lines and exactly one code.result. Never lets a token reach the VPS.
 */
export async function runCodingTask(run: CodeRun, deps: TaskDeps): Promise<void> {
  const secrets = [run.credentials.github?.token, run.credentials.deploy?.token];
  const clean = (s: string) => scrubSecrets(s, secrets);
  const step = (agent: "alice" | "iqra" | "bridge", text: string) =>
    deps.report({ type: "code.progress", taskId: run.taskId, agent, text: clean(text).slice(0, 500) });
  let attempts = 0;
  let ws: Workspace | undefined;
  const result = (r: Omit<Extract<BridgeToVps, { type: "code.result" }>, "type" | "taskId" | "attempts">) =>
    deps.report({
      type: "code.result",
      taskId: run.taskId,
      attempts,
      ...(ws?.branch ? { branch: ws.branch } : {}),
      ...(ws?.backupPath ? { backupPath: ws.backupPath } : {}),
      ...r,
      summary: clean(r.summary).slice(0, 4000),
      ...(r.error ? { error: clean(r.error).slice(0, 1000) } : {}),
    });

  try {
    step("bridge", "Preparing the workspace");
    ws = await deps.prepare(run);
    if (ws.backupPath) step("bridge", `Backup saved: ${ws.backupPath}`);
    if (ws.backupSkipped?.length) {
      const names = ws.backupSkipped.slice(0, 10).join(", ") + (ws.backupSkipped.length > 10 ? ` and ${ws.backupSkipped.length - 10} more` : "");
      step("bridge", `Not in the backup (in use by another program): ${names}`);
    }

    let problems: string[] = [];
    let alice = "";
    let report: IqraReport | undefined;
    while (attempts <= FIX_ROUNDS) {
      attempts++;
      const prompt =
        attempts === 1
          ? `Task: ${run.summary}`
          : `Task: ${run.summary}\n\nIqra checked your work and found these problems. Fix exactly these:\n${problems.map((p) => `- ${p}`).join("\n")}`;
      step("alice", attempts === 1 ? "Starting the change" : `Fixing Iqra's findings (round ${attempts - 1})`);
      alice = (await deps.claude({ role: "alice", cwd: ws.dir, prompt, onStep: (t) => step("alice", t), signal: deps.signal })).text;
      if (alice.trimStart().startsWith("NEEDS_OK:")) {
        return result({ status: "needs_ok", summary: alice.trimStart().slice("NEEDS_OK:".length).trim() });
      }
      step("iqra", "Checking Alice's work");
      const base = ws.baseBranch ? `The base branch is ${ws.baseBranch}.` : "This folder has no git history; look at the changed files.";
      const url = run.project.liveUrl && ws.kind === "pc_folder" ? ` A URL for the page: ${run.project.liveUrl}.` : "";
      const r = await deps.claude({
        role: "iqra",
        cwd: ws.dir,
        prompt: `Task given to Alice: ${run.summary}\n${base}${url}\n\nAlice's summary:\n${alice}`,
        schema: IqraReport,
        onStep: (t) => step("iqra", t),
        signal: deps.signal,
      });
      report = IqraReport.parse(r.data);
      if (report.pass) break;
      problems = report.problems.length ? report.problems : ["Iqra's checks failed without a specific problem; run the checks and fix what fails."];
      step("iqra", `Found ${problems.length} problem(s)`);
    }
    if (!report?.pass) {
      return result({ status: "failed", summary: `Iqra still found problems after ${FIX_ROUNDS} fix rounds:\n${problems.map((p) => `- ${p}`).join("\n")}`, error: "Checks did not pass" });
    }

    step("bridge", ws.hasRemote ? "Pushing, opening the pull request and merging" : "Saving the change");
    const pub = await deps.publish(ws, run, alice);
    if (pub.status === "failed") return result({ status: "failed", summary: `${alice}\n\n${pub.note}`, ...(pub.prUrl ? { prUrl: pub.prUrl } : {}), error: pub.note });

    // Merged from here on: nothing below may report the task as failed or "not merged".
    let status: "done" | "done_with_problem" = pub.status;
    let summary = `${alice}\n\n${pub.note}`;
    if (pub.liveUrl) {
      step("iqra", `Checking the live site ${pub.liveUrl}`);
      try {
        const live = await deps.liveCheck(pub.liveUrl, run, ws);
        if (!live.pass) {
          status = "done_with_problem";
          summary += `\n\nThe live site check found:\n${live.problems.map((p) => `- ${p}`).join("\n")}`;
        }
      } catch {
        status = "done_with_problem";
        summary += "\n\nMerged, but Iqra could not finish checking the live site. Please open it once yourself.";
      }
    }
    return result({ status, summary, ...(pub.prUrl ? { prUrl: pub.prUrl } : {}), ...(pub.liveUrl ? { liveUrl: pub.liveUrl } : {}) });
  } catch (err) {
    if (deps.signal.aborted) return result({ status: "failed", summary: "Cancelled by you. Nothing was merged.", error: "Cancelled by you" });
    if (err instanceof CodingLimitError) return result({ status: "limit", summary: "Claude usage limit reached", resetAt: err.resetAt.toISOString() });
    const message = err instanceof Error ? err.message : String(err);
    return result({ status: "failed", summary: `The task stopped: ${message}`, error: message });
  }
}
