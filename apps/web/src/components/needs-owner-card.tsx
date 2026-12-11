"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, MessageCircleWarning } from "lucide-react";
import { stamp, useTimezone } from "./timezone";

export type NeedsOwnerView = {
  id: number;
  body: string;
  receivedAt: string;
  clientName: string | null;
};

/** A client message Nexi could not handle: the owner answers it on WhatsApp, then clears it here. */
export function NeedsOwnerCard({ message }: { message: NeedsOwnerView }) {
  const router = useRouter();
  const tz = useTimezone();
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function answered() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/messages/${message.id}/answered`, {
      method: "POST",
    });
    setBusy(false);
    if (res.status === 404) return router.refresh();
    if (!res.ok) return setError("Could not save that. Try again.");
    setLeaving(true);
    setTimeout(() => router.refresh(), 260);
  }

  return (
    <article
      data-testid="needs-owner-card"
      className={`transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        leaving ? "translate-x-6 opacity-0" : ""
      }`}
    >
      <header>
        <p className="flex items-center gap-2 text-[12px] text-warn">
          <MessageCircleWarning size={14} aria-hidden="true" />
          Needs your reply
        </p>
        <h3 className="mt-2 truncate nexi-display text-[22px] leading-tight">{message.clientName ?? "Client"}</h3>
        <p className="mt-1 text-[13px] leading-6 text-ink-soft">Nexi could not handle this one. Please answer it on WhatsApp.</p>
      </header>
      <blockquote className="mt-4 whitespace-pre-wrap rounded-md bg-cream p-4 text-[14px] leading-7 shadow-[inset_2px_0_0_var(--line-strong)]">
        {message.body}
      </blockquote>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-rust-deep">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || leaving}
          data-action="approve"
          onClick={answered}
          className="inline-flex items-center gap-2 rounded-md bg-rust px-4 py-2 text-[13px] font-semibold text-on-rust hover:bg-rust-hover disabled:opacity-50"
        >
          {busy ? (
            <LoaderCircle
              size={15}
              aria-hidden="true"
              className="animate-spin"
            />
          ) : (
            <Check size={15} aria-hidden="true" />
          )}
          I answered it
        </button>
        <time
          className="ml-auto text-[12px] text-ink-soft"
          dateTime={message.receivedAt}
        >
          {stamp(message.receivedAt, tz)}
        </time>
      </div>
    </article>
  );
}
