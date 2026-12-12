"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { stamp, useTimezone } from "./timezone";
import { announceApproved } from "./undo-toast";
import { AgentAvatar, agentColor } from "./agent-avatar";
import type { AgentId } from "@nexi/shared";
import { MonitorPlay, AlarmClock, Check, CircleAlert, FileText, LoaderCircle, MessageCircle, Pencil, Receipt, RotateCcw, Trash2, Wallet, X, type LucideIcon, Code2 } from "lucide-react";

export type ApprovalView = {
  id: number;
  kind: string;
  clientName: string | null;
  reason: string;
  preview: string;
  createdAt: string;
  status?: "pending" | "failed";
  lastError?: string | null;
  /** Hidden from the list until this time (Later). */
  snoozedUntil?: string | null;
};

const KIND: Record<string, { label: string; icon: LucideIcon; draftBy?: string; agent?: AgentId; noEdit?: boolean }> = {
  client_reply: { label: "Client reply", icon: MessageCircle, draftBy: "Dona's draft", agent: "reply-writer" },
  lead_welcome: { label: "Website lead welcome", icon: MessageCircle, draftBy: "Nexi's draft", agent: "manager" },
  yt_comment_reply: { label: "YouTube comment", icon: MonitorPlay, draftBy: "Mahi's draft", agent: "youtube" },
  coding_start: { label: "Start coding", icon: Code2, agent: "coding", noEdit: true },
  send_file: { label: "Send file", icon: FileText },
  payment: { label: "Payment", icon: Wallet },
  invoice: { label: "Invoice", icon: Receipt },
  delete: { label: "Delete", icon: Trash2 },
};

export function ApprovalCard({ approval, snoozed = false }: { approval: ApprovalView; snoozed?: boolean }) {
  const router = useRouter();
  const tz = useTimezone();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(approval.preview);
  const [busy, setBusy] = useState<"approve" | "reject" | "retry" | null>(null);
  const [leaving, setLeaving] = useState<"approve" | "reject" | "retry" | null>(null);
  const failed = approval.status === "failed";
  const [error, setError] = useState<string | null>(null);
  const kind = KIND[approval.kind] ?? { label: approval.kind, icon: FileText };
  const Icon = kind.icon;

  const [later, setLater] = useState(false);

  /** Later: hide the card for a while (null shows it again now). */
  async function snooze(minutes: number | null) {
    setError(null);
    const res = await fetch(`/api/approvals/${approval.id}/snooze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ minutes }),
    });
    if (res.status === 409) return router.refresh();
    if (!res.ok) return setError("Could not snooze it. Try again.");
    setLater(false);
    setLeaving("reject");
    setTimeout(() => router.refresh(), 260);
  }

  async function decide(decision: "approve" | "reject" | "retry") {
    setBusy(decision);
    setError(null);
    const res = await fetch(`/api/approvals/${approval.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision, ...(editing && decision === "approve" ? { editedText: text } : {}) }),
    });
    setBusy(null);
    if (res.status === 409) return router.refresh();
    if (!res.ok) return setError("Could not save your decision. Try again.");
    if (decision === "approve") {
      const who = approval.clientName ? ` to ${approval.clientName}` : "";
      announceApproved({ id: approval.id, label: approval.kind === "client_reply" ? `Reply${who}` : kind.label });
    }
    // Let the card glide out before the list refreshes.
    setLeaving(decision);
    setTimeout(() => router.refresh(), 260);
  }

  return (
    <article
      data-testid="approval-card"
      className={`transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        leaving ? (leaving === "approve" ? "translate-x-6 opacity-0" : "-translate-x-6 opacity-0") : ""
      }`}
    >
      <header>
        <p className="flex items-center gap-2 text-[12px] text-ink-soft">
          {kind.agent ? <AgentAvatar id={kind.agent} size={18} /> : <Icon size={14} aria-hidden="true" />}
          {kind.label}
          {kind.draftBy && !editing ? ` · ${kind.draftBy}` : ""}
        </p>
        <h3 className="mt-2 truncate nexi-display text-[22px] leading-tight">{approval.clientName ?? kind.label}</h3>
        <p className="mt-1 text-[13px] leading-6 text-ink-soft">{approval.reason}</p>
      </header>

      {failed && (
        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-blush px-4 py-3 text-[13px] text-rust-deep">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Not sent. </span>
            {approval.lastError ?? "The last attempt failed."}
          </span>
        </p>
      )}

      <div className="mt-4">
        {editing ? (
          <textarea
            aria-label="Edit reply"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            className="w-full rounded-md border border-line bg-cream p-4 text-[14px] leading-7"
          />
        ) : (
          <blockquote className="whitespace-pre-wrap rounded-md bg-cream p-4 text-[14px] leading-7" style={{ boxShadow: `inset 3px 0 0 ${kind.agent ? agentColor(kind.agent) : "var(--line-strong)"}, 0 0 0 1px var(--line)` }}>{approval.preview}</blockquote>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 text-[13px] text-rust-deep">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {failed ? (
          <button
            type="button"
            disabled={busy !== null || leaving !== null}
            data-action="approve"
            onClick={() => decide("retry")}
            className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
          >
            {busy === "retry" ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <RotateCcw size={16} aria-hidden="true" />}
            Retry
          </button>
        ) : (
        <>
        <button
          type="button"
          disabled={busy !== null || leaving !== null}
          data-action="approve"
          onClick={() => decide("approve")}
          className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
        >
          {busy === "approve" ? <LoaderCircle size={16} aria-hidden="true" className="animate-spin" /> : <Check size={16} aria-hidden="true" />}
          {editing ? "Approve edited" : "Approve"}
        </button>
        {!kind.noEdit && (
        <button
          type="button"
          disabled={busy !== null || leaving !== null}
          data-action="edit"
          onClick={() => setEditing((v) => !v)}
          className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] font-medium hover:border-line-strong hover:bg-sand"
        >
          <Pencil size={15} aria-hidden="true" />
          {editing ? "Cancel edit" : "Edit"}
        </button>
        )}
        {snoozed ? (
          <button
            type="button"
            onClick={() => snooze(null)}
            className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] font-medium hover:border-line-strong hover:bg-sand"
          >
            <AlarmClock size={15} aria-hidden="true" />
            Show now
          </button>
        ) : (
          <button
            type="button"
            aria-expanded={later}
            data-action="later"
            onClick={() => setLater((v) => !v)}
            className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-[13px] font-medium hover:border-line-strong hover:bg-sand"
          >
            <AlarmClock size={15} aria-hidden="true" />
            Later
          </button>
        )}
        <button
          type="button"
          disabled={busy !== null || leaving !== null}
          data-action="reject"
          onClick={() => decide("reject")}
          className="inline-flex items-center gap-2 rounded-md px-4 py-2 text-[13px] font-medium text-ink-soft hover:bg-rust-deep/10 hover:text-rust-deep"
        >
          {busy === "reject" ? <LoaderCircle size={15} aria-hidden="true" className="animate-spin" /> : <X size={15} aria-hidden="true" />}
          Reject
        </button>
        </>
        )}
        <time className="ml-auto text-[12px] text-ink-soft" dateTime={approval.createdAt}>
          {stamp(approval.createdAt, tz)}
        </time>
      </div>
      {later && !snoozed && (
        <div role="group" aria-label="Show it again in" className="nexi-pop mt-3 flex flex-wrap gap-2">
          {(
            [
              ["1 hour", 60],
              ["3 hours", 180],
              ["Tomorrow", 1440],
            ] as const
          ).map(([label, minutes]) => (
            <button key={label} type="button" onClick={() => snooze(minutes)} className="rounded-sm border border-line px-3 py-1 text-[12px] font-medium hover:bg-sand">
              {label}
            </button>
          ))}
        </div>
      )}
      {snoozed && <p className="mt-3 text-[12px] text-ink-soft">Snoozed until {stamp(approval.snoozedUntil!, tz)}. It comes back by itself.</p>}
    </article>
  );
}
