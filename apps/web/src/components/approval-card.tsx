"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FileText, MessageCircle, Pencil, Receipt, Trash2, Wallet, X, type LucideIcon } from "lucide-react";

export type ApprovalView = {
  id: number;
  kind: string;
  clientName: string | null;
  reason: string;
  preview: string;
  createdAt: string;
};

const KIND: Record<string, { label: string; icon: LucideIcon; draftBy?: string }> = {
  client_reply: { label: "Client reply", icon: MessageCircle, draftBy: "Dona's draft" },
  send_file: { label: "Send file", icon: FileText },
  payment: { label: "Payment", icon: Wallet },
  invoice: { label: "Invoice", icon: Receipt },
  delete: { label: "Delete", icon: Trash2 },
};

export function ApprovalCard({ approval }: { approval: ApprovalView }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(approval.preview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = KIND[approval.kind] ?? { label: approval.kind, icon: FileText };
  const Icon = kind.icon;

  async function decide(decision: "approve" | "reject") {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/approvals/${approval.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision, ...(editing && decision === "approve" ? { editedText: text } : {}) }),
    });
    setBusy(false);
    if (res.status === 409) return router.refresh();
    if (!res.ok) return setError("Could not save your decision. Try again.");
    router.refresh();
  }

  return (
    <article data-testid="approval-card" className="rounded-band border border-rust-tint bg-blush p-4 sm:p-5">
      <header className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-rust text-on-rust">
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold tracking-[-0.01em]">{approval.clientName ?? kind.label}</p>
          <p className="text-[13px] text-ink-soft">{approval.reason}</p>
        </div>
        <span className="shrink-0 rounded-full border border-rust-tint bg-paper px-2 py-0.5 text-[11px] font-semibold text-rust-deep">
          {kind.label}
        </span>
      </header>

      <div className="mt-4">
        {kind.draftBy && !editing && <p className="mb-1.5 text-[12px] font-semibold text-ink-soft">{kind.draftBy}</p>}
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
        <button
          type="button"
          disabled={busy}
          onClick={() => decide("approve")}
          className="inline-flex items-center gap-1.5 rounded-md bg-rust px-4 py-2 text-[13px] font-bold text-on-rust hover:bg-rust-deep disabled:opacity-50"
        >
          <Check size={16} aria-hidden="true" />
          {editing ? "Approve edited" : "Approve"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setEditing((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-2 text-[13px] font-semibold hover:border-ink-soft"
        >
          <Pencil size={15} aria-hidden="true" />
          {editing ? "Cancel edit" : "Edit"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => decide("reject")}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-[13px] font-semibold text-rust-deep hover:bg-paper"
        >
          <X size={15} aria-hidden="true" />
          Reject
        </button>
        <time className="ml-auto text-[12px] text-ink-soft" dateTime={approval.createdAt}>
          {new Date(approval.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
        </time>
      </div>
    </article>
  );
}
