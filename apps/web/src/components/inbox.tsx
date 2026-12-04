"use client";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Code2, Newspaper } from "lucide-react";
import { tabOf, TABS, type InboxItem, type InboxTab } from "@/lib/inbox";
import type { CodingTaskView } from "@/lib/coding-data";
import { ApprovalCard } from "./approval-card";
import { NeedsOwnerCard } from "./needs-owner-card";
import { ChaiCup } from "./illustrations";
import { stamp, useTimezone } from "./timezone";

export type KeyedItem = InboxItem & { key: string };

const CODING_STATUS: Record<string, string> = { needs_ok: "Needs your OK", failed: "Not finished", done_with_problem: "Done, check it" };
const KIND_LABEL: Record<string, string> = {
  client_reply: "Client reply",
  coding_start: "Start coding",
  send_file: "Send file",
  payment: "Payment",
  invoice: "Invoice",
  delete: "Delete",
};

/** One line per item in the list: who, what, when. */
function rowText(item: KeyedItem): { title: string; sub: string; at: string | null; dot: string } {
  if (item.type === "approval") {
    const a = item.approval;
    const failed = a.status === "failed";
    return {
      title: a.clientName ?? KIND_LABEL[a.kind] ?? a.kind,
      sub: `${failed ? "Not sent" : (KIND_LABEL[a.kind] ?? a.kind)} · ${a.reason}`,
      at: a.createdAt,
      dot: failed || tabOf(item) === "money" ? "bg-rust-deep" : "bg-rust",
    };
  }
  if (item.type === "needs") return { title: item.message.clientName ?? "Client", sub: `Needs your reply · ${item.message.body}`, at: item.message.receivedAt, dot: "bg-warn" };
  return { title: item.task.project, sub: `Coding · ${CODING_STATUS[item.task.status] ?? item.task.status}`, at: null, dot: "bg-ink-soft" };
}

function ago(iso: string, now: Date): string {
  const m = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (m < 60) return `${m}m`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

/** The left column: kind filters and a roomy list of everything waiting, with Nexi's brief pinned on top. */
export function InboxList(props: {
  items: KeyedItem[];
  counts: Record<InboxTab, number>;
  tab: InboxTab;
  onTab: (t: InboxTab) => void;
  selected: number;
  briefOpen: boolean;
  onSelect: (index: number) => void;
  onBrief: () => void;
  briefAt: string | null;
  now: Date;
}) {
  const tz = useTimezone();
  return (
    <section aria-labelledby="approvals-heading" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3">
        <h2 id="approvals-heading" className="text-[13px] font-semibold text-ink-soft">
          Waiting for you
        </h2>
      </div>
      <div role="tablist" aria-label="Kinds" className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {TABS.filter((t) => t.id === "all" || props.counts[t.id] > 0).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={props.tab === t.id}
            onClick={() => props.onTab(t.id)}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-medium transition-colors ${
              props.tab === t.id ? "border-ink bg-ink text-cream" : "border-line text-ink-soft hover:border-ink-soft hover:text-ink"
            }`}
          >
            {t.label}
            <span className="tabular-nums opacity-70">{props.counts[t.id]}</span>
          </button>
        ))}
      </div>

      <ul className="-mx-2 mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
        <li>
          <button
            type="button"
            onClick={props.onBrief}
            aria-current={props.briefOpen || undefined}
            className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-4 text-left transition-colors ${
              props.briefOpen ? "border-rust-tint bg-blush" : "border-transparent hover:bg-paper"
            }`}
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ok-tint text-rust">
              <Newspaper size={15} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium">Nexi&apos;s brief</span>
              <span className="block truncate text-[12px] text-ink-soft">{props.briefAt ? `Updated ${stamp(props.briefAt, tz)}` : "Preparing your first brief"}</span>
            </span>
          </button>
        </li>
        {props.items.map((item, i) => {
          const r = rowText(item);
          const active = !props.briefOpen && i === props.selected;
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => props.onSelect(i)}
                aria-current={active || undefined}
                className={`w-full rounded-2xl border px-4 py-4 text-left transition-colors ${active ? "border-rust-tint bg-blush" : "border-transparent hover:bg-paper"}`}
              >
                <span className="flex items-center gap-3">
                  <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${r.dot}`} />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{r.title}</span>
                  {r.at && <span className="shrink-0 text-[11px] tabular-nums text-ink-soft">{ago(r.at, props.now)}</span>}
                </span>
                <span className="mt-1 block truncate pl-5 text-[12px] text-ink-soft">{r.sub}</span>
              </button>
            </li>
          );
        })}
        {props.items.length === 0 && (
          <li className="px-4 py-8 text-center">
            <ChaiCup size={56} />
            <p className="mt-2 text-[13px] text-ink-soft">Nothing needs your approval right now. Time for chai.</p>
          </li>
        )}
      </ul>
    </section>
  );
}

function CodingCard({ task }: { task: CodingTaskView }) {
  return (
    <article data-testid="coding-card">
      <p className="text-[12px] text-ink-soft">Coding · {CODING_STATUS[task.status] ?? task.status}</p>
      <h3 className="mt-2 text-[20px] font-semibold tracking-[-0.02em]">{task.project}</h3>
      <p className="mt-4 rounded-2xl bg-paper p-4 text-[14px] leading-7">{task.summary}</p>
      <div className="mt-4">
        <Link href="/code" data-action="open" className="inline-flex items-center gap-2 rounded-md bg-rust px-5 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover">
          <Code2 size={15} aria-hidden="true" /> Open Code
        </Link>
      </div>
    </article>
  );
}

/** The selected item, with previous/next and a counter. */
export function InboxDetail(props: { item: KeyedItem | undefined; position: number; total: number; onMove: (d: number) => void; onBack?: () => void }) {
  const { item } = props;
  return (
    <section aria-label="Selected item" className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2">
        {props.onBack && (
          <button type="button" onClick={props.onBack} className="rounded-md px-3 py-1 text-[12px] font-medium text-ink-soft hover:bg-paper lg:hidden">
            <ChevronLeft size={14} aria-hidden="true" className="inline" /> List
          </button>
        )}
        <span className="flex-1" />
        {props.total > 0 && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => props.onMove(-1)} aria-label="Previous" className="grid h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-paper hover:text-ink">
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span data-testid="inbox-counter" className="min-w-12 text-center text-[12px] font-medium tabular-nums text-ink-soft">
              {props.position + 1} / {props.total}
            </span>
            <button type="button" onClick={() => props.onMove(1)} aria-label="Next" className="grid h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-paper hover:text-ink">
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div className="mt-2 min-h-0 overflow-y-auto">
        {item ? (
          <div key={item.key} data-inbox-current className="nexi-pop">
            {item.type === "approval" ? (
              <ApprovalCard approval={item.approval} />
            ) : item.type === "needs" ? (
              <NeedsOwnerCard message={item.message} />
            ) : (
              <CodingCard task={item.task} />
            )}
          </div>
        ) : (
          <p className="py-8 text-center text-[14px] text-ink-soft">All clear. Ask Nexi anything below.</p>
        )}
      </div>
    </section>
  );
}
