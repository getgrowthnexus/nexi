"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellOff, Eye, XCircle } from "lucide-react";
import { Select } from "@/components/select";
import { stamp, useTimezone } from "@/components/timezone";

const DURATIONS = [
  { value: "60", label: "1 hour" },
  { value: "240", label: "4 hours" },
  { value: "480", label: "8 hours" },
  { value: "1440", label: "1 day" },
  { value: "4320", label: "3 days" },
  { value: "10080", label: "7 days" },
];

const btn = "rounded-md border border-line bg-paper px-3 py-2 text-[13px] font-semibold hover:border-line-strong disabled:opacity-50";

/** Per-client switches. They only change how Nexi handles this one client's WhatsApp messages. */
export function ClientControls(props: { clientId: number; monitorOnly: boolean; snoozedUntil: string | null; pendingApprovals: number }) {
  const { clientId, monitorOnly, snoozedUntil, pendingApprovals } = props;
  const router = useRouter();
  const tz = useTimezone();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [minutes, setMinutes] = useState("240");
  const [confirming, setConfirming] = useState(false);
  const [rejected, setRejected] = useState<number | null>(null);

  async function call(path: string, body?: unknown): Promise<Response | null> {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/clients/${clientId}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) setError("Could not save. Try again.");
      else router.refresh();
      return res.ok ? res : null;
    } catch {
      setError("Could not save. Try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function rejectAll() {
    const res = await call("reject-approvals");
    setConfirming(false);
    if (res) setRejected(((await res.json()) as { rejected: number }).rejected);
  }

  return (
    <div className="space-y-4" data-testid="client-controls">
      <div className="flex flex-wrap items-center gap-3">
        <Eye size={18} aria-hidden="true" className="text-ink-soft" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">Monitor only</p>
          <p className="text-[12px] text-ink-soft">Messages are still received, saved and read, but no reply drafts are made.</p>
        </div>
        <button type="button" role="switch" aria-checked={monitorOnly} disabled={busy} onClick={() => call("controls", { monitorOnly: !monitorOnly })} className={btn}>
          {monitorOnly ? "On" : "Off"}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <BellOff size={18} aria-hidden="true" className="text-ink-soft" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">Snooze</p>
          <p className="text-[12px] text-ink-soft" data-testid="snooze-status">
            {snoozedUntil ? `Snoozed until ${stamp(snoozedUntil, tz)}. It switches off by itself.` : "No reply drafts for a chosen time. It switches off by itself."}
          </p>
        </div>
        {snoozedUntil ? (
          <button type="button" disabled={busy} onClick={() => call("controls", { snoozeMinutes: null })} className={btn}>
            End snooze
          </button>
        ) : (
          <span className="flex items-center gap-2">
            <span className="w-32">
              <Select label="Snooze for" value={minutes} options={DURATIONS} onChange={setMinutes} />
            </span>
            <button type="button" disabled={busy} onClick={() => call("controls", { snoozeMinutes: Number(minutes) })} className={btn}>
              Snooze
            </button>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <XCircle size={18} aria-hidden="true" className="text-ink-soft" />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">Pending approvals</p>
          <p className="text-[12px] text-ink-soft">
            {rejected !== null
              ? `Rejected ${rejected}. Nothing was sent to the client and nothing was deleted.`
              : `${pendingApprovals} waiting. Rejecting sends nothing to the client and deletes nothing.`}
          </p>
        </div>
        {confirming ? (
          <span className="flex items-center gap-2" role="alertdialog" aria-label="Confirm reject all">
            <span className="text-[13px] font-semibold">Reject {pendingApprovals}?</span>
            <button type="button" disabled={busy} onClick={rejectAll} className={`${btn} border-rust text-rust-deep`}>
              Yes, reject
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={btn}>
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" disabled={busy || pendingApprovals === 0} onClick={() => setConfirming(true)} className={btn}>
            Reject all pending approvals
          </button>
        )}
      </div>
      {error && <p className="text-[12px] text-rust-deep">{error}</p>}
    </div>
  );
}
