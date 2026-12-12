"use client";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CircleAlert, Code2, FileText, MessageCircle, MessageCircleWarning, Receipt, Trash2, Wallet, type LucideIcon } from "lucide-react";
import { kindOf, TABS, type InboxItem, type InboxTab } from "@/lib/inbox";
import type { CodingTaskView } from "@/lib/coding-data";
import { ApprovalCard } from "./approval-card";
import { NeedsOwnerCard } from "./needs-owner-card";
import { ChaiCup } from "./illustrations";
import { agentColor } from "./agent-avatar";

export type KeyedItem = InboxItem & { key: string; snoozed: boolean };

const CODING_STATUS: Record<string, string> = { needs_ok: "Needs your OK", failed: "Not finished", done_with_problem: "Done, check it" };
const KIND_LABEL: Record<string, string> = {
  client_reply: "Client reply",
  lead_welcome: "Website lead welcome",
  coding_start: "Start coding",
  send_file: "Send file",
  payment: "Payment",
  invoice: "Invoice",
  delete: "Delete",
};

const KIND_ICON: Record<string, LucideIcon> = {
  client_reply: MessageCircle,
  lead_welcome: MessageCircle,
  coding_start: Code2,
  send_file: FileText,
  payment: Wallet,
  invoice: Receipt,
  delete: Trash2,
};
const TILE = {
  calm: "text-ink-soft",
  money: "text-rust-deep",
  warn: "text-warn",
} as const;

/** The colour of the agent who brought the item in (Zen for unanswered chats, Dona for replies, Alice for code). */
function rowColor(item: KeyedItem): string {
  if (item.type === "needs") return agentColor("whatsapp-client");
  if (item.type === "coding") return agentColor("coding");
  if (item.approval.kind === "client_reply") return agentColor("reply-writer");
  if (item.approval.kind === "coding_start") return agentColor("coding");
  if (item.approval.kind === "yt_comment_reply") return agentColor("youtube");
  return agentColor("manager");
}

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

/** Kind filters and a compact list of everything waiting for a decision. */
export function InboxList(props: {
  items: KeyedItem[];
  counts: Record<InboxTab, number>;
  tab: InboxTab;
  onTab: (t: InboxTab) => void;
  selected: number;
  onSelect: (index: number) => void;
  now: Date;
}) {
  return (
    <section aria-label="Everything waiting" className="flex flex-col">
      <div role="tablist" aria-label="Kinds" className="flex gap-1 overflow-x-auto px-2 pb-1">
        {TABS.filter((t) => t.id === "all" || props.counts[t.id] > 0).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={props.tab === t.id}
            onClick={() => props.onTab(t.id)}
            className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-1 text-[12px] font-medium transition-colors ${
              props.tab === t.id ? "bg-sand text-ink" : "text-ink-soft hover:text-ink"
            }`}
          >
            {t.label}
            <span className="tabular-nums text-ink-soft">{props.counts[t.id]}</span>
          </button>
        ))}
      </div>

      <ul className="mt-2 space-y-px">
        {props.items.map((item, i) => {
          const r = rowText(item);
          const { Icon, tile } = rowIcon(item);
          const active = i === props.selected;
          return (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => props.onSelect(i)}
                aria-current={active || undefined}
                className={`relative flex w-full items-center gap-3 rounded-md py-3 pl-4 pr-3 text-left transition-colors ${active ? "bg-sand" : "hover:bg-sand/60"}`}
              >
                <span aria-hidden="true" className="absolute bottom-3 left-1 top-3 w-[3px] rounded-full" style={{ background: rowColor(item) }} />
                <span className={`grid h-6 w-6 shrink-0 place-items-center ${tile}`}>
                  <Icon size={15} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{r.title}</span>
                    {r.at && <span className="shrink-0 text-[11px] tabular-nums text-ink-soft">{ago(r.at, props.now)}</span>}
                  </span>
                  <span className="block truncate text-[12px] text-ink-soft">{r.sub}</span>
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
      <h3 className="nexi-display mt-2 text-[22px] leading-tight">{task.project}</h3>
      <p className="mt-4 rounded-md bg-cream p-4 text-[14px] leading-7">{task.summary}</p>
      <div className="mt-4">
        <Link href="/code" data-action="open" className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover">
          <Code2 size={15} aria-hidden="true" /> Open Code
        </Link>
      </div>
    </article>
  );
}

/** The selected item, with previous/next and a counter. */
export function InboxDetail(props: { item: KeyedItem | undefined; position: number; total: number; onMove: (d: number) => void }) {
  const { item } = props;
  return (
    <section aria-label="Selected item" className="relative flex min-h-0 flex-col">
      <div className="absolute -right-2 -top-2 z-10 flex items-center gap-2">
        {props.total > 0 && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => props.onMove(-1)} aria-label="Previous" className="grid h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-sand hover:text-ink">
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span data-testid="inbox-counter" className="min-w-12 text-center text-[12px] font-medium tabular-nums text-ink-soft">
              {props.position + 1} / {props.total}
            </span>
            <button type="button" onClick={() => props.onMove(1)} aria-label="Next" className="grid h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-sand hover:text-ink">
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div>
        {item ? (
          <div key={item.key} data-inbox-current className="nexi-pop [&_header]:pr-24">
            {item.type === "approval" ? (
              <ApprovalCard approval={item.approval} snoozed={item.snoozed} />
            ) : item.type === "needs" ? (
              <NeedsOwnerCard message={item.message} />
            ) : (
              <CodingCard task={item.task} />
            )}
          </div>
        ) : (
          <p className="py-8 text-center text-[14px] text-ink-soft">All clear.</p>
        )}
      </div>
    </section>
  );
}
