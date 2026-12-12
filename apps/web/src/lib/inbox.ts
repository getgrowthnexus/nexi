import type { ApprovalView } from "@/components/approval-card";
import type { NeedsOwnerView } from "@/components/needs-owner-card";
import type { CodingTaskView } from "./coding-data";

/** One thing on Home that waits for the owner. */
export type InboxItem =
  | { type: "approval"; approval: ApprovalView }
  | { type: "needs"; message: NeedsOwnerView }
  | { type: "coding"; task: CodingTaskView };

export type InboxTab = "all" | "replies" | "coding" | "money" | "other" | "snoozed";
export const TABS: { id: InboxTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "replies", label: "Replies" },
  { id: "coding", label: "Coding" },
  { id: "money", label: "Money" },
  { id: "other", label: "Other" },
  { id: "snoozed", label: "Snoozed" },
];

/** Kind tab of an item (a snoozed card is only in "snoozed"). */
export function tabOf(item: InboxItem, now = new Date()): Exclude<InboxTab, "all"> {
  return isSnoozed(item, now) ? "snoozed" : kindOf(item);
}

/** What kind of thing an item is, ignoring any snooze. */
export function kindOf(item: InboxItem): Exclude<InboxTab, "all" | "snoozed"> {
  if (item.type === "needs") return "replies";
  if (item.type === "coding") return "coding";
  const k = item.approval.kind;
  if (k === "client_reply" || k === "yt_comment_reply" || k === "lead_welcome") return "replies";
  if (k === "coding_start") return "coding";
  if (k === "payment" || k === "invoice") return "money";
  return "other";
}

export const isSnoozed = (item: InboxItem, now = new Date()): boolean =>
  item.type === "approval" && !!item.approval.snoozedUntil && Date.parse(item.approval.snoozedUntil) > now.getTime();

export const keyOf = (item: InboxItem): string =>
  item.type === "approval" ? `approval-${item.approval.id}` : item.type === "needs" ? `needs-${item.message.id}` : `coding-${item.task.id}`;

/**
 * Everything waiting for the owner, most urgent first: sends that failed, client messages Nexi gave up
 * on, coding that needs a look, then approvals oldest first (a client waiting longest comes first).
 */
export function buildInbox(approvals: ApprovalView[], needs: NeedsOwnerView[], coding: CodingTaskView[], now = new Date()): (InboxItem & { key: string; snoozed: boolean })[] {
  const failed = approvals.filter((a) => a.status === "failed");
  const pending = approvals.filter((a) => a.status !== "failed").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const items: InboxItem[] = [
    ...failed.map((approval) => ({ type: "approval" as const, approval })),
    ...needs.map((message) => ({ type: "needs" as const, message })),
    ...coding.map((task) => ({ type: "coding" as const, task })),
    ...pending.map((approval) => ({ type: "approval" as const, approval })),
  ];
  return items.map((i) => ({ ...i, key: keyOf(i), snoozed: isSnoozed(i, now) }));
}

export function filterTab<T extends InboxItem & { snoozed?: boolean }>(items: T[], tab: InboxTab): T[] {
  if (tab === "snoozed") return items.filter((i) => i.snoozed);
  const awake = items.filter((i) => !i.snoozed);
  return tab === "all" ? awake : awake.filter((i) => kindOf(i) === tab);
}

export function countByTab(items: (InboxItem & { snoozed?: boolean })[]): Record<InboxTab, number> {
  const counts: Record<InboxTab, number> = { all: 0, replies: 0, coding: 0, money: 0, other: 0, snoozed: 0 };
  for (const i of items) {
    if (i.snoozed) {
      counts.snoozed++;
      continue;
    }
    counts.all++;
    counts[kindOf(i)]++;
  }
  return counts;
}

/**
 * Where to stand after the list changed (a decision, a refresh, a new item): on the same item if it is
 * still there, else on the item that took its place, else one step back.
 */
export function keepPosition(before: string[], after: string[], index: number): number {
  if (!after.length) return 0;
  const current = before[index];
  const same = current === undefined ? -1 : after.indexOf(current);
  if (same >= 0) return same;
  return Math.min(index, after.length - 1);
}
