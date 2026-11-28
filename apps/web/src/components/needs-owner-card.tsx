"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, MessageCircleWarning } from "lucide-react";

export type NeedsOwnerView = {
  id: number;
  body: string;
  receivedAt: string;
  clientName: string | null;
};

/** A client message Nexi could not handle: the owner answers it on WhatsApp, then clears it here. */
export function NeedsOwnerCard({ message }: { message: NeedsOwnerView }) {
  const router = useRouter();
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
      className={`rounded-band border border-line bg-paper p-4 transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] sm:p-6 ${
        leaving ? "translate-x-6 opacity-0" : ""
      }`}
    >
      <header className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-blush text-rust-deep">
          <MessageCircleWarning size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold tracking-[-0.01em]">
            {message.clientName ?? "Client"}
          </p>
          <p className="text-[13px] text-ink-soft">
            Nexi could not handle this one. Please answer it on WhatsApp.
          </p>
        </div>
      </header>
      <blockquote className="mt-4 whitespace-pre-wrap rounded-md bg-cream p-3 text-[14px] leading-6">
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
          onClick={answered}
          className="inline-flex items-center gap-2 rounded-md border border-line bg-paper px-3 py-2 text-[13px] font-semibold hover:border-ink-soft disabled:opacity-50"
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
          {new Date(message.receivedAt).toLocaleString("en-GB", {
            timeZone: "Asia/Karachi",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          })}
        </time>
      </div>
    </article>
  );
}
