"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { stamp, useTimezone } from "./timezone";
import { Check, CircleAlert, FileText, LoaderCircle, MessageCircle, Pencil, Receipt, RotateCcw, Trash2, Wallet, X, type LucideIcon, Code2 } from "lucide-react";

export type ApprovalView = {
  id: number;
  kind: string;
  clientName: string | null;
  reason: string;
  preview: string;
  createdAt: string;
  status?: "pending" | "failed";
  lastError?: string | null;
};

const KIND: Record<string, { label: string; icon: LucideIcon; draftBy?: string; noEdit?: boolean }> = {
  client_reply: { label: "Client reply", icon: MessageCircle, draftBy: "Dona's draft" },
  coding_start: { label: "Start coding", icon: Code2, noEdit: true },
  send_file: { label: "Send file", icon: FileText },
  payment: { label: "Payment", icon: Wallet },
  invoice: { label: "Invoice", icon: Receipt },
  delete: { label: "Delete", icon: Trash2 },
};

export function ApprovalCard({ approval }: { approval: ApprovalView }) {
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
    // Let the card glide out before the list refreshes.
    setLeaving(decision);
    setTimeout(() => router.refresh(), 260);
  }

  return (
    <article
      data-testid="approval-card"
      className={`rounded-band border border-rust-tint bg-blush p-4 transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] sm:p-6 ${
        leaving ? (leaving === "approve" ? "translate-x-6 opacity-0" : "-translate-x-6 opacity-0") : ""
      }`}
    >
      <header className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-rust text-on-rust">
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold tracking-[-0.01em]">{approval.clientName ?? kind.label}</p>
          <p className="text-[13px] text-ink-soft">{approval.reason}</p>
        </div>
        <span className="shrink-0 rounded-full border border-rust-tint bg-paper px-2 py-1 text-[11px] font-semibold text-rust-deep">
          {kind.label}
        </span>
      </header>

      {failed && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-rust-tint bg-paper px-3 py-2 text-[13px] text-rust-deep">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>
            <span className="font-bold">Not sent. </span>
            {approval.lastError ?? "The last attempt failed."}
          </span>
        </p>
      )}

      <div className="mt-4">
        {kind.draftBy && !editing && <p className="mb-2 text-[12px] font-semibold text-ink-soft">{kind.draftBy}</p>}
        {editing ? (
          <textarea
            aria-label="Edit reply"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            className="w-full rounded-md border border-line bg-paper p-3 text-[14px] leading-6"
          />
        ) : (
          <blockquote className="whitespace-pre-wrap rounded-md bg-paper p-3 text-[14px] leading-6 shadow-soft">{approval.preview}</blockquote>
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
            className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-bold text-on-rust hover:bg-rust-deep disabled:opacity-50"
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
          className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-bold text-on-rust hover:bg-rust-deep disabled:opacity-50"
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
          className="inline-flex items-center gap-2 rounded-md border border-line bg-paper px-3 py-2 text-[13px] font-semibold hover:border-ink-soft"
        >
          <Pencil size={15} aria-hidden="true" />
          {editing ? "Cancel edit" : "Edit"}
        </button>
        )}
        <button
          type="button"
          disabled={busy !== null || leaving !== null}
          data-action="reject"
          onClick={() => decide("reject")}
          className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-[13px] font-semibold text-rust-deep hover:bg-paper"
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
    </article>
  );
}
