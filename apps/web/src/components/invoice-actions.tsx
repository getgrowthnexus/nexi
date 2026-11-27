"use client";
import { useState } from "react";
import { Hourglass } from "lucide-react";

/** Invoice changes never apply directly: each one creates an approval card. */
export function InvoiceActions({ invoiceId, status }: { invoiceId: number; status: "draft" | "sent" | "paid" }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const next = status === "draft" ? { to: "sent", label: "Mark sent" } : status === "sent" ? { to: "paid", label: "Mark paid" } : null;
  if (!next) return null;
  if (state === "done")
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-soft">
        <Hourglass size={14} aria-hidden="true" /> Sent for approval
      </span>
    );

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
      {state === "error" && <span className="text-[12px] text-rust-deep">Could not send. Try again.</span>}
      <button
        type="button"
        onClick={request}
        disabled={state === "busy"}
        className="rounded-md border border-line bg-cream px-3 py-1.5 text-[13px] font-semibold hover:border-ink-soft disabled:opacity-50"
      >
        {next.label}
      </button>
    </span>
  );
}
