"use client";
import { useState } from "react";

/** Invoice changes never apply directly: each one creates an approval card. */
export function InvoiceActions({ invoiceId, status }: { invoiceId: number; status: "draft" | "sent" | "paid" }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const next = status === "draft" ? { to: "sent", label: "Mark sent" } : status === "sent" ? { to: "paid", label: "Mark paid" } : null;
  if (!next) return null;
  if (state === "done") return <span className="text-xs opacity-70">Sent for approval</span>;

  async function request() {
    setState("busy");
    const res = await fetch(`/api/invoices/${invoiceId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: next!.to }),
    });
    setState(res.ok ? "done" : "error");
  }

  return (
    <span className="flex items-center gap-2">
      {state === "error" && <span className="text-xs text-red-600">Failed</span>}
      <button
        type="button"
        onClick={request}
        disabled={state === "busy"}
        className="rounded-md border border-neutral-300 px-2 py-1 text-xs disabled:opacity-50 dark:border-neutral-700"
      >
        {next.label}
      </button>
    </span>
  );
}
