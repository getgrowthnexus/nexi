"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileDiff, GitBranch, GitPullRequest, LoaderCircle, RotateCcw, X } from "lucide-react";
import { AgentAvatar, agentColor } from "./agent-avatar";
import { stamp, useTimezone } from "./timezone";

export type Step = { id: number; agent: string; text: string; at: string };
export type TaskItem = {
  id: number;
  project: string;
  summary: string;
  size: "small" | "big";
  status: string;
  prUrl: string | null;
  branch?: string | null;
  liveUrl: string | null;
  backupPath: string | null;
  result: string | null;
  lastError: string | null;
  createdAt: string;
  endedAt: string | null;
};

const STATUS: Record<string, { label: string; tone: string }> = {
  running: { label: "Working", tone: "text-rust-text" },
  queued: { label: "In the queue", tone: "text-ink-soft" },
  waiting_start: { label: "Waiting for your Start", tone: "text-warn" },
  done: { label: "Done", tone: "text-ok" },
  done_with_problem: { label: "Done, check it", tone: "text-warn" },
  failed: { label: "Not finished", tone: "text-rust-deep" },
  needs_ok: { label: "Needs your OK", tone: "text-warn" },
  cancelled: { label: "Cancelled", tone: "text-ink-soft" },
};
const AGENT: Record<string, "coding" | "tester" | "manager"> = { alice: "coding", iqra: "tester", bridge: "manager" };
const AGENT_NAME: Record<string, string> = { alice: "Alice", iqra: "Iqra", bridge: "Nexi" };

function CancelButton({ task }: { task: TaskItem }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Cancel ${task.summary}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch(`/api/coding/${task.id}/cancel`, { method: "POST" });
        router.refresh();
        setBusy(false);
      }}
      className="inline-flex h-8 items-center gap-2 rounded-md border border-line px-3 text-[12px] font-medium hover:border-line-strong hover:bg-sand disabled:opacity-50"
    >
      {busy ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <X size={14} aria-hidden="true" />}
      Cancel
    </button>
  );
}

/** Puts a stopped task back in the queue (same task, same branch). */
function RetryButton({ task }: { task: TaskItem }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        aria-label={`Retry ${task.summary}`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(false);
          const res = await fetch(`/api/coding/${task.id}/retry`, { method: "POST" });
          setBusy(false);
          if (res.ok || res.status === 409) router.refresh();
          else setError(true);
        }}
        className="inline-flex h-8 items-center gap-2 rounded-md bg-rust px-3 text-[12px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
      >
        {busy ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <RotateCcw size={14} aria-hidden="true" />}
        Retry
      </button>
      {error && <span role="alert" className="text-[12px] text-rust-deep">Could not retry. Try again.</span>}
    </span>
  );
}

function Links({ task }: { task: TaskItem }) {
  if (!task.prUrl && !task.liveUrl && !task.branch) return null;
  return (
    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-medium">
      {task.prUrl && (
        <a href={task.prUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink hover:underline">
          <GitPullRequest size={14} aria-hidden="true" />
          Pull request
        </a>
      )}
      {task.prUrl && (
        <a href={`${task.prUrl.replace(/\/$/, "")}/files`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink hover:underline">
          <FileDiff size={14} aria-hidden="true" />
          Files changed
        </a>
      )}
      {task.branch && (
        <span className="inline-flex items-center gap-1 text-ink-soft">
          <GitBranch size={14} aria-hidden="true" />
          <code className="text-[12px]">{task.branch}</code>
        </span>
      )}
      {task.liveUrl && (
        <a href={task.liveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ink hover:underline">
          <ExternalLink size={14} aria-hidden="true" />
          Live site
        </a>
      )}
    </p>
  );
}

function TaskCard({ task, tz, children }: { task: TaskItem; tz: string; children?: React.ReactNode }) {
  const st = STATUS[task.status];
  return (
    <article className="rounded-lg border border-line bg-paper p-4">
      <p className="flex items-center gap-2 text-[12px] text-ink-soft">
        <span className="truncate">{task.project}</span>
        {task.size === "big" && <span className="rounded-sm bg-sand px-1 text-[11px]">big</span>}
        <span className="flex-1" />
        {task.endedAt && <time className="shrink-0 tabular-nums">{stamp(task.endedAt, tz)}</time>}
      </p>
      <p className="mt-1 text-[14px] font-semibold leading-snug">{task.summary}</p>
      {st && task.status !== "done" && task.status !== "running" && <p className={`mt-2 text-[12px] font-medium ${st.tone}`}>{st.label}</p>}
      {task.lastError && task.status === "failed" && <p className="mt-2 rounded-md bg-rust-deep/10 px-3 py-2 text-[12px] text-rust-deep">{task.lastError}</p>}
      {task.result && <p className="mt-2 line-clamp-4 whitespace-pre-line text-[12px] leading-5 text-ink-soft">{task.result}</p>}
      {task.backupPath && <p className="mt-2 truncate text-[11px] text-ink-soft">Backup: {task.backupPath}</p>}
      <Links task={task} />
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </article>
  );
}

function Column({ id, title, count, dot, children, empty }: { id: string; title: string; count: number; dot: string; children: React.ReactNode; empty: string }) {
  return (
    <section aria-labelledby={id} className="nexi-noscroll flex min-h-0 min-w-[260px] flex-1 flex-col border-b border-line last:border-0 md:overflow-y-auto md:border-b-0 md:border-r">
      <h2 id={id} className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-cream px-4 text-[15px] font-bold tracking-[-0.01em]">
        <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: dot }} />
        {title}
        <span className="text-[13px] font-medium tabular-nums text-ink-soft">{count}</span>
      </h2>
      <div className="flex flex-col gap-3 p-3">
        {count === 0 ? <p className="rounded-lg border border-dashed border-line-strong px-3 py-6 text-center text-[12px] text-ink-soft">{empty}</p> : children}
      </div>
    </section>
  );
}

const NEEDS = ["failed", "needs_ok", "done_with_problem"];

/**
 * The Code board: four columns in the order work flows (Queue, Working now, Needs you, Done). The running
 * task's steps stream in live; any status change reloads the board.
 */
export function CodeLive({ running, steps: initialSteps, queue, recent }: { running: TaskItem | null; steps: Step[]; queue: TaskItem[]; recent: TaskItem[] }) {
  const router = useRouter();
  const tz = useTimezone();
  const [steps, setSteps] = useState(initialSteps);
  const last = useRef(initialSteps.at(-1)?.id ?? 0);
  const runningId = running?.id;

  useEffect(() => setSteps(initialSteps), [initialSteps]);

  useEffect(() => {
    const es = new EventSource(`/api/events?only=coding&codingAfter=${last.current}`);
    es.addEventListener("coding", (e) => {
      const data = JSON.parse((e as MessageEvent).data) as { events: (Step & { taskId: number })[]; changed: boolean };
      const mine = data.events.filter((x) => x.taskId === runningId && x.id > last.current);
      if (data.events.length) last.current = Math.max(last.current, ...data.events.map((x) => x.id));
      if (mine.length) setSteps((s) => [...s, ...mine]);
      if (data.changed) router.refresh();
    });
    return () => es.close();
  }, [runningId, router]);

  const needs = recent.filter((t) => NEEDS.includes(t.status));
  const done = recent.filter((t) => !NEEDS.includes(t.status));

  return (
    <div className="nexi-noscroll flex min-h-0 flex-1 flex-col overflow-x-auto md:flex-row">
      <Column id="queue-heading" title="Queue" count={queue.length} dot="var(--line-strong)" empty="Nothing waiting. New tasks from Home land here.">
        {queue.map((t) => (
          <TaskCard key={t.id} task={t} tz={tz}>
            <CancelButton task={t} />
          </TaskCard>
        ))}
      </Column>

      <Column id="now-heading" title="Working now" count={running ? 1 : 0} dot={agentColor("coding")} empty="Alice is free. Ask Nexi on Home for a code change.">
        {running && (
          <article className="rounded-lg bg-paper p-4 shadow-[0_0_0_1px_var(--line),inset_3px_0_0_var(--agent-alice)]">
            <p className="flex items-center gap-2 text-[12px] text-ink-soft">
              <span className="nexi-live-dot" style={{ "--dot": agentColor("coding") } as React.CSSProperties} />
              {running.project}
            </p>
            <p className="mt-1 text-[14px] font-medium leading-snug">{running.summary}</p>
            <ol className="mt-3 space-y-3 border-t border-line pt-3 text-[12px]">
              {steps.map((s) => (
                <li key={s.id} className="nexi-pop grid grid-cols-[20px_1fr] gap-x-2">
                  <AgentAvatar id={AGENT[s.agent] ?? "manager"} size={20} />
                  <span className="min-w-0">
                    <span className="font-semibold">{AGENT_NAME[s.agent] ?? s.agent}</span> {s.text}
                    <span className="block text-[11px] tabular-nums text-ink-soft">{stamp(s.at, tz)}</span>
                  </span>
                </li>
              ))}
              {steps.length === 0 && <li className="text-ink-soft">Starting…</li>}
            </ol>
            <div className="mt-3">
              <CancelButton task={running} />
            </div>
          </article>
        )}
      </Column>

      <Column id="needs-heading" title="Needs you" count={needs.length} dot="var(--warn)" empty="Nothing to check.">
        {needs.map((t) => (
          <TaskCard key={t.id} task={t} tz={tz}>
            {t.status === "failed" && <RetryButton task={t} />}
          </TaskCard>
        ))}
      </Column>

      <Column id="recent-heading" title="Done" count={done.length} dot="var(--ok)" empty="No finished tasks yet.">
        {done.map((t) => (
          <TaskCard key={t.id} task={t} tz={tz}>
            {t.status === "cancelled" && <RetryButton task={t} />}
          </TaskCard>
        ))}
      </Column>
    </div>
  );
}
