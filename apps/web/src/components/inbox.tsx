"use client";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CircleAlert, Code2, FileText, Inbox as InboxIcon, MessageCircle, MessageCircleWarning, Newspaper, Receipt, Trash2, Wallet, type LucideIcon } from "lucide-react";
import { kindOf, TABS, type InboxItem, type InboxTab } from "@/lib/inbox";
import type { CodingTaskView } from "@/lib/coding-data";
import { ApprovalCard } from "./approval-card";
import { NeedsOwnerCard } from "./needs-owner-card";
import { ChaiCup } from "./illustrations";
import { stamp, useTimezone } from "./timezone";

export type KeyedItem = InboxItem & { key: string; snoozed: boolean };

const CODING_STATUS: Record<string, string> = { needs_ok: "Needs your OK", failed: "Not finished", done_with_problem: "Done, check it" };
const KIND_LABEL: Record<string, string> = {
  client_reply: "Client reply",
  coding_start: "Start coding",
  send_file: "Send file",
  payment: "Payment",
  invoice: "Invoice",
  delete: "Delete",
};

const KIND_ICON: Record<string, LucideIcon> = {
  client_reply: MessageCircle,
  coding_start: Code2,
  send_file: FileText,
  payment: Wallet,
  invoice: Receipt,
  delete: Trash2,
};
const TILE = {
  calm: "bg-sand text-ink",
  money: "bg-rust-deep/10 text-rust-deep",
  warn: "bg-warn-tint text-warn",
} as const;

/** The icon tile for a row: what kind of thing it is, tinted only when it needs care. */
function rowIcon(item: KeyedItem): { Icon: LucideIcon; tile: string } {
  if (item.type === "needs") return { Icon: MessageCircleWarning, tile: TILE.warn };
  if (item.type === "coding") return { Icon: Code2, tile: TILE.calm };
  if (item.approval.status === "failed") return { Icon: CircleAlert, tile: TILE.money };
  return { Icon: KIND_ICON[item.approval.kind] ?? FileText, tile: kindOf(item) === "money" ? TILE.money : TILE.calm };
}

/** One line per item in the list: who, what, when. */
function rowText(item: KeyedItem): { title: string; sub: string; at: string | null } {
  if (item.type === "approval") {
    const a = item.approval;
    const failed = a.status === "failed";
    return {
      title: a.clientName ?? KIND_LABEL[a.kind] ?? a.kind,
      sub: `${failed ? "Not sent" : (KIND_LABEL[a.kind] ?? a.kind)} · ${a.reason}`,
      at: a.createdAt,
    };
  }
  if (item.type === "needs") return { title: item.message.clientName ?? "Client", sub: `Needs your reply · ${item.message.body}`, at: item.message.receivedAt };
  return { title: item.task.project, sub: `Coding · ${CODING_STATUS[item.task.status] ?? item.task.status}`, at: null };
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
      <h2 id="approvals-heading" className="flex items-center gap-2 text-[13px] font-medium text-ink-soft">
        <InboxIcon size={15} aria-hidden="true" />
        Waiting for you
      </h2>
      <div role="tablist" aria-label="Kinds" className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {TABS.filter((t) => t.id === "all" || props.counts[t.id] > 0).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={props.tab === t.id}
            onClick={() => props.onTab(t.id)}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-medium transition-colors ${
              props.tab === t.id ? "border-transparent bg-rust text-on-rust shadow-soft" : "border-line text-ink-soft hover:border-ink-soft hover:text-ink"
            }`}
          >
            {t.label}
            <span className="tabular-nums opacity-70">{props.counts[t.id]}</span>
          </button>
        ))}
      </div>

      <ul className="-mx-2 mt-6 min-h-0 flex-1 space-y-3 overflow-y-auto px-2 pb-4">
        <li>
          <button
            type="button"
            onClick={props.onBrief}
            aria-current={props.briefOpen || undefined}
            className={`flex w-full items-center gap-4 rounded-[20px] border px-5 py-5 text-left transition-colors ${
              props.briefOpen ? "nexi-raised border-transparent" : "border-transparent hover:bg-paper/60"
            }`}
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sand text-ink">
              <Newspaper size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium">Nexi&apos;s brief</span>
              <span className="block truncate text-[12px] text-ink-soft">{props.briefAt ? `Updated ${stamp(props.briefAt, tz)}` : "Preparing your first brief"}</span>
            </span>
          </button>
        </li>
        {props.items.map((item, i) => {
          const r = rowText(item);
          const { Icon, tile } = rowIcon(item);
          const active = !props.briefOpen && i === props.selected;
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => props.onSelect(i)}
                aria-current={active || undefined}
                className={`flex w-full items-center gap-4 rounded-[20px] border px-5 py-5 text-left transition-colors ${active ? "nexi-raised border-transparent" : "border-transparent hover:bg-paper/60"}`}
              >
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tile}`}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{r.title}</span>
                    {r.at && <span className="shrink-0 text-[11px] tabular-nums text-ink-soft">{ago(r.at, props.now)}</span>}
                  </span>
                  <span className="mt-1 block truncate text-[12px] text-ink-soft">{r.sub}</span>
                </span>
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
      <h3 className="mt-2 text-[22px] font-bold tracking-[-0.03em]">{task.project}</h3>
      <p className="mt-4 rounded-2xl bg-blush p-4 text-[14px] leading-7">{task.summary}</p>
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
              <ApprovalCard approval={item.approval} snoozed={item.snoozed} />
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
