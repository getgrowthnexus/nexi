"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Code2, Keyboard } from "lucide-react";
import { buildInbox, countByTab, filterTab, keepPosition, TABS, type InboxTab } from "@/lib/inbox";
import type { CodingTaskView } from "@/lib/coding-data";
import { ApprovalCard, type ApprovalView } from "./approval-card";
import { NeedsOwnerCard, type NeedsOwnerView } from "./needs-owner-card";
import { ChaiCup } from "./illustrations";

const CODING_STATUS: Record<string, string> = { needs_ok: "Needs your OK", failed: "Not finished", done_with_problem: "Done, check it" };

function CodingCard({ task }: { task: CodingTaskView }) {
  return (
    <article data-testid="coding-card" className="rounded-band border border-line bg-paper p-4 sm:p-6">
      <header className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-ink text-cream">
          <Code2 size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold tracking-[-0.01em]">{task.project}</p>
          <p className="text-[13px] font-semibold text-rust-deep">{CODING_STATUS[task.status] ?? task.status}</p>
        </div>
        <span className="shrink-0 rounded-full border border-line bg-cream px-2 py-1 text-[11px] font-semibold text-ink-soft">Coding</span>
      </header>
      <p className="mt-4 rounded-md bg-cream p-3 text-[14px] leading-6">{task.summary}</p>
      <div className="mt-4">
        <Link href="/code" data-action="open" className="inline-flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-[13px] font-bold text-cream hover:opacity-90">
          Open Code
        </Link>
      </div>
    </article>
  );
}

/** Short label for the "up next" chips. */
function chipLabel(item: ReturnType<typeof buildInbox>[number]): string {
  if (item.type === "approval") return item.approval.clientName ?? item.approval.reason;
  if (item.type === "needs") return item.message.clientName ?? "Client";
  return item.task.project;
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * Everything waiting for the owner in one fixed box: one card at a time, a counter, tabs per kind,
 * arrows and keyboard keys (← → to move, A approve, E edit, R reject). The page itself never scrolls.
 */
export function Inbox(props: { approvals: ApprovalView[]; needs: NeedsOwnerView[]; coding: CodingTaskView[] }) {
  const all = useMemo(() => buildInbox(props.approvals, props.needs, props.coding), [props.approvals, props.needs, props.coding]);
  const counts = countByTab(all);
  const [tab, setTab] = useState<InboxTab>("all");
  const items = filterTab(all, tab);
  const keys = items.map((i) => i.key);
  const [index, setIndex] = useState(0);
  const prevKeys = useRef(keys);
  const boxRef = useRef<HTMLElement>(null);

  // After a decision (the list refreshes) stay on the next item instead of jumping to the top.
  const joined = keys.join(",");
  useEffect(() => {
    setIndex((i) => keepPosition(prevKeys.current, keys, i));
    prevKeys.current = keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keys is derived from joined
  }, [joined]);

  const pos = Math.min(index, Math.max(items.length - 1, 0));
  const current = items[pos];
  const go = (d: number) => setIndex(() => (items.length ? (pos + d + items.length) % items.length : 0));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const card = boxRef.current?.querySelector("[data-inbox-current]");
      const press = (action: string) => (card?.querySelector(`[data-action="${action}"]`) as HTMLElement | null)?.click();
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === "j") go(1);
      else if (k === "arrowleft" || k === "k") go(-1);
      else if (k === "a") press("approve");
      else if (k === "r") press("reject");
      else if (k === "e") press("edit");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <section ref={boxRef} aria-labelledby="approvals-heading" className="flex min-h-0 flex-1 flex-col rounded-band border border-line bg-paper shadow-soft">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 id="approvals-heading" className="flex-1 text-[15px] font-bold">
          Waiting for you
        </h2>
        {items.length > 0 && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => go(-1)} aria-label="Previous" className="grid h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-sand hover:text-ink">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span data-testid="inbox-counter" className="min-w-14 text-center text-[13px] font-bold tabular-nums">
              {pos + 1} / {items.length}
            </span>
            <button type="button" onClick={() => go(1)} aria-label="Next" className="grid h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-sand hover:text-ink">
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      <div role="tablist" aria-label="Kinds" className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2">
        {TABS.filter((t) => t.id === "all" || counts[t.id] > 0).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setIndex(0);
            }}
            className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1 text-[12px] font-semibold transition-colors ${
              tab === t.id ? "bg-ink text-cream" : "text-ink-soft hover:bg-sand hover:text-ink"
            }`}
          >
            {t.label}
            <span className={`rounded-full px-2 text-[11px] ${tab === t.id ? "bg-rust text-on-rust" : "bg-sand"}`}>{counts[t.id]}</span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        {!current ? (
          <div className="grid h-full place-items-center text-center">
            <div>
              <ChaiCup size={64} />
              <p className="mt-2 text-[14px] text-ink-soft">Nothing needs your approval right now. Time for chai.</p>
            </div>
          </div>
        ) : (
          <div key={current.key} data-inbox-current className="nexi-pop">
            {current.type === "approval" ? (
              <ApprovalCard approval={current.approval} />
            ) : current.type === "needs" ? (
              <NeedsOwnerCard message={current.message} />
            ) : (
              <CodingCard task={current.task} />
            )}
          </div>
        )}
      </div>

      {items.length > 1 && (
        <footer className="flex items-center gap-2 border-t border-line px-3 py-2">
          <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Next</span>
          <ul className="flex min-w-0 flex-1 gap-1 overflow-hidden">
            {items
              .slice(pos + 1)
              .concat(items.slice(0, pos))
              .slice(0, 6)
              .map((i) => (
                <li key={i.key}>
                  <button
                    type="button"
                    onClick={() => setIndex(items.indexOf(i))}
                    className="max-w-[140px] truncate rounded-full border border-line bg-cream px-3 py-1 text-[12px] font-semibold hover:border-ink-soft"
                  >
                    {chipLabel(i)}
                  </button>
                </li>
              ))}
          </ul>
          <span className="hidden shrink-0 items-center gap-1 text-[11px] text-ink-soft xl:flex" title="Keys: ← → move, A approve, E edit, R reject">
            <Keyboard size={14} aria-hidden="true" /> ← → A E R
          </span>
        </footer>
      )}
    </section>
  );
}
