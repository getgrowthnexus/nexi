"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type ApprovalView = {
  id: number;
  kind: string;
  clientName: string | null;
  reason: string;
  preview: string;
  createdAt: string;
};

const KIND_LABEL: Record<string, string> = {
  client_reply: "Client reply",
  send_file: "Send file",
  payment: "Payment",
  invoice: "Invoice",
  delete: "Delete",
};

export function ApprovalCard({ approval }: { approval: ApprovalView }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(approval.preview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approve" | "reject") {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/approvals/${approval.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision, ...(editing && decision === "approve" ? { editedText: text } : {}) }),
    });
    setBusy(false);
    if (res.status === 409) {
      router.refresh();
      return;
    }
    if (!res.ok) return setError("Could not save. Try again.");
    router.refresh();
  }

  return (
    <article
      data-testid="approval-card"
      className="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800"
    >
      <header className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">
          {KIND_LABEL[approval.kind] ?? approval.kind}
          {approval.clientName ? ` · ${approval.clientName}` : ""}
        </span>
        <time className="text-xs opacity-60" dateTime={approval.createdAt}>
          {new Date(approval.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" })}
        </time>
      </header>
      <p className="text-sm opacity-70">{approval.reason}</p>
      {editing ? (
        <textarea
          aria-label="Edit reply"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          className="w-full rounded-md border border-neutral-300 bg-transparent p-2 text-sm dark:border-neutral-700"
        />
      ) : (
        <blockquote className="whitespace-pre-wrap rounded-md bg-neutral-100 p-3 text-sm dark:bg-neutral-900">{approval.preview}</blockquote>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => decide("approve")}
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
        >
          {editing ? "Approve edited" : "Approve"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setEditing((v) => !v)}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm dark:border-neutral-700"
        >
          {editing ? "Cancel edit" : "Edit"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => decide("reject")}
          className="rounded-md px-3 py-1.5 text-sm text-red-600"
        >
          Reject
        </button>
      </div>
    </article>
  );
}
