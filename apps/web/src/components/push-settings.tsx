"use client";
import { useEffect, useState } from "react";
import { BellOff, BellRing, LoaderCircle } from "lucide-react";
import { SectionTitle } from "./brand";

type State = "checking" | "unsupported" | "not-configured" | "blocked" | "off" | "on" | "busy";

function toKey(base64: string): Uint8Array {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Phone and desktop notifications for approvals (urgent) and briefs. */
export function PushSettings({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
    if (!publicKey) return setState("not-configured");
    if (Notification.permission === "denied") return setState("blocked");
    void navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setState(sub ? "on" : "off"))
      .catch(() => setState("off"));
  }, [publicKey]);

  async function turnOn() {
    setError(null);
    setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey!) as BufferSource });
      const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) throw new Error("save failed");
      setState("on");
    } catch {
      setError("Could not turn on alerts on this device. Try again.");
      setState("off");
    }
  }

  async function turnOff() {
    setState("busy");
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
    setState("off");
  }

  const note: Partial<Record<State, string>> = {
    unsupported: "This browser cannot show alerts. On iPhone, add Nexi to your Home Screen first, then open it from there.",
    "not-configured": "Phone alerts need VAPID keys on the server (see the runbook).",
    blocked: "Alerts are blocked for this site. Allow notifications in your browser settings, then reload.",
  };

  return (
    <section aria-labelledby="push-heading">
      <SectionTitle id="push-heading" hint="Notifications on this phone or computer.">Phone alerts</SectionTitle>
      <div className="space-y-3 rounded-lg border border-line bg-paper p-4 text-[14px] sm:p-6">
        <p className="text-ink-soft">Get a notification when something needs your approval, and when Nexi&apos;s brief is ready. Turn it on on each phone or computer you use.</p>
        {note[state] ? (
          <p className="rounded-md bg-sand px-3 py-2 text-[13px]">{note[state]}</p>
        ) : (
          <button
            type="button"
            disabled={state === "checking" || state === "busy"}
            onClick={state === "on" ? turnOff : turnOn}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-3 text-[13px] font-semibold disabled:opacity-50 ${
              state === "on" ? "border border-line bg-cream text-ink hover:border-line-strong" : "bg-rust text-on-rust hover:bg-rust-hover"
            }`}
          >
            {state === "busy" || state === "checking" ? (
              <LoaderCircle size={15} aria-hidden="true" className="animate-spin" />
            ) : state === "on" ? (
              <BellRing size={15} aria-hidden="true" />
            ) : (
              <BellOff size={15} aria-hidden="true" />
            )}
            {state === "on" ? "Phone alerts are on (tap to turn off)" : "Turn on phone alerts"}
          </button>
        )}
        {error && <p className="text-[13px] text-rust-deep">{error}</p>}
      </div>
    </section>
  );
}
