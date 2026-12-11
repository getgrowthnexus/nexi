"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export const STAGE_LABEL = {
  inquiry: "Inquiry",
  quoted: "Quoted",
  in_progress: "In progress",
  review: "Client review",
  delivered: "Delivered",
  lost: "Lost",
} as const;
export type Stage = keyof typeof STAGE_LABEL;

/** Moves one order to another stage. The change stays inside Nexi; nobody is messaged. */
export function OrderStage({ orderId, stage, title }: { orderId: number; stage: Stage; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function move(next: Stage) {
    if (next === stage) return;
    setBusy(true);
    setError(false);
    const res = await fetch(`/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stage: next }),
    });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError(true);
  }

  return (
    <span className="flex items-center gap-2">
      <label className="sr-only" htmlFor={`stage-${orderId}`}>
        Stage for {title}
      </label>
      <select
        id={`stage-${orderId}`}
        value={stage}
        disabled={busy}
        onChange={(e) => move(e.target.value as Stage)}
        className="h-8 rounded-md border border-line bg-cream px-2 text-[12px] font-medium text-ink hover:border-line-strong disabled:opacity-50"
      >
        {Object.entries(STAGE_LABEL).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      {error && <span className="text-[12px] text-rust-deep">Could not move it. Try again.</span>}
    </span>
  );
}
