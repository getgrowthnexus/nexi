"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, GitPullRequest, LoaderCircle, X } from "lucide-react";
import { AgentAvatar } from "./agent-avatar";
import { SectionTitle } from "./brand";
import { stamp, useTimezone } from "./timezone";

export type Step = { id: number; agent: string; text: string; at: string };
export type TaskItem = {
  id: number;
  project: string;
  summary: string;
  size: "small" | "big";
  status: string;
  prUrl: string | null;
  liveUrl: string | null;
  backupPath: string | null;
  result: string | null;
  lastError: string | null;
  createdAt: string;
  endedAt: string | null;
};

const STATUS: Record<string, { label: string; tone: string }> = {
  running: { label: "Working", tone: "text-rust" },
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
      className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-[12px] font-semibold hover:border-ink-soft disabled:opacity-50"
    >
      {busy ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <X size={14} aria-hidden="true" />}
      Cancel
    </button>
  );
}

function Links({ task }: { task: TaskItem }) {
  if (!task.prUrl && !task.liveUrl) return null;
  return (
    <p className="mt-2 flex flex-wrap gap-4 text-[13px] font-semibold">
      {task.prUrl && (
        <a href={task.prUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-rust hover:underline">
          <GitPullRequest size={14} aria-hidden="true" />
          Pull request
        </a>
      )}
      {task.liveUrl && (
        <a href={task.liveUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-rust hover:underline">
          <ExternalLink size={14} aria-hidden="true" />
          Live site
        </a>
      )}
    </p>
  );
}

/** The Code page's live part: the running task's steps stream in; any status change reloads the lists. */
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

  return (
    <div className="space-y-8">
      <section aria-labelledby="now-heading">
        <SectionTitle id="now-heading">Working now</SectionTitle>
        {running ? (
          <article className="rounded-band border border-line bg-paper p-4 shadow-soft sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-ink-soft">{running.project}</p>
                <p className="text-[16px] font-semibold">{running.summary}</p>
              </div>
              <CancelButton task={running} />
            </div>
            <ol className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]">
              {steps.map((s) => (
                <li key={s.id} className="nexi-pop flex items-start gap-3">
                  <AgentAvatar id={AGENT[s.agent] ?? "manager"} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{AGENT_NAME[s.agent] ?? s.agent}</span> {s.text}
                  </span>
                  <span className="shrink-0 text-[12px] text-ink-soft">{stamp(s.at, tz)}</span>
                </li>
              ))}
              {steps.length === 0 && <li className="text-ink-soft">Starting…</li>}
            </ol>
          </article>
        ) : (
          <p className="rounded-band border border-line bg-paper p-4 text-[14px] text-ink-soft shadow-soft sm:p-6">
            Alice is free. Ask Nexi on Home for a code change, for example &quot;JUC site par contact button theek karo&quot;.
          </p>
        )}
      </section>

      {queue.length > 0 && (
        <section aria-labelledby="queue-heading">
          <SectionTitle id="queue-heading">Queue</SectionTitle>
          <ul className="space-y-4">
            {queue.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-band border border-line bg-paper p-4 shadow-soft">
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-ink-soft">
                    {t.project} · <span className={STATUS[t.status]?.tone}>{STATUS[t.status]?.label ?? t.status}</span>
                  </p>
                  <p className="font-semibold">{t.summary}</p>
                </div>
                <CancelButton task={t} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="recent-heading">
        <SectionTitle id="recent-heading">Recent</SectionTitle>
        {recent.length === 0 ? (
          <p className="text-[14px] text-ink-soft">No finished tasks yet.</p>
        ) : (
          <ul className="space-y-4">
            {recent.map((t) => (
              <li key={t.id} className="rounded-band border border-line bg-paper p-4 shadow-soft">
                <p className="text-[12px] font-semibold text-ink-soft">
                  {t.project} · <span className={STATUS[t.status]?.tone}>{STATUS[t.status]?.label ?? t.status}</span>
                  {t.endedAt ? ` · ${stamp(t.endedAt, tz)}` : ""}
                </p>
                <p className="font-semibold">{t.summary}</p>
                {t.result && <p className="mt-2 whitespace-pre-line text-[13px] text-ink-soft">{t.result}</p>}
                {t.backupPath && <p className="mt-2 text-[12px] text-ink-soft">Backup: {t.backupPath}</p>}
                <Links task={t} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
