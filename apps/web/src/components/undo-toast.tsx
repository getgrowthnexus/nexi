"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Undo2 } from "lucide-react";
import { UNDO_MS } from "@nexi/shared";

type Approved = { id: number; label: string };
type State = { item: Approved; at: number; phase: "waiting" | "undoing" | "undone" | "late" | "gone" } | null;

/** Called by an approval card right after the owner approves it. */
export function announceApproved(item: Approved) {
  window.dispatchEvent(new CustomEvent<Approved>("nexi:approved", { detail: item }));
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/**
 * The Undo bar: after Approve, the action waits UNDO_MS on the server. Here the owner sees the countdown
 * and can take it back with the button or the Z key. Taken back = the card returns to the inbox.
 */
export function UndoToast() {
  const router = useRouter();
  const [state, setState] = useState<State>(null);
  const [left, setLeft] = useState(UNDO_MS);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideLater = useCallback((ms: number) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setState(null), ms);
  }, []);

  const undo = useCallback(async () => {
    if (!state || state.phase !== "waiting") return;
    setState({ ...state, phase: "undoing" });
    const res = await fetch(`/api/approvals/${state.item.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "undo" }),
    });
    setState({ ...state, phase: res.ok ? "undone" : "late" });
    hideLater(3500);
    if (res.ok) router.refresh();
  }, [state, hideLater, router]);

  useEffect(() => {
    const onApproved = (e: Event) => {
      const item = (e as CustomEvent<Approved>).detail;
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setLeft(UNDO_MS);
      setState({ item, at: Date.now(), phase: "waiting" });
    };
    window.addEventListener("nexi:approved", onApproved);
    return () => window.removeEventListener("nexi:approved", onApproved);
  }, []);

  useEffect(() => {
    if (state?.phase !== "waiting") return;
    const t = setInterval(() => {
      const rest = UNDO_MS - (Date.now() - state.at);
      setLeft(Math.max(rest, 0));
      if (rest <= 0) {
        setState((s) => (s && s.phase === "waiting" ? { ...s, phase: "gone" } : s));
        hideLater(2500);
      }
    }, 200);
    return () => clearInterval(t);
  }, [state, hideLater]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (state?.phase === "waiting") {
        e.preventDefault();
        void undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, undo]);

  if (!state) return null;
  const seconds = Math.ceil(left / 1000);
  const text = {
    waiting: `${state.item.label} goes out in ${seconds}s`,
    undoing: "Taking it back…",
    undone: "Taken back. The card is in your inbox again.",
    late: "Too late, it is already on its way.",
    gone: `${state.item.label} is on its way.`,
  }[state.phase];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-8">
      <div
        role="status"
        aria-live="polite"
        data-testid="undo-toast"
        className="nexi-pop pointer-events-auto relative flex min-w-[300px] max-w-md items-center gap-3 overflow-hidden rounded-full bg-ink py-2 pl-5 pr-2 text-[13px] font-medium text-cream shadow-pop"
      >
        {state.phase === "gone" || state.phase === "undone" ? <Check size={15} aria-hidden="true" /> : null}
        <span className="min-w-0 flex-1 truncate">{text}</span>
        {(state.phase === "waiting" || state.phase === "undoing") && (
          <button
            type="button"
            onClick={() => void undo()}
            disabled={state.phase === "undoing"}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-cream/15 px-4 py-2 text-[13px] font-semibold text-cream hover:bg-cream/25"
          >
            {state.phase === "undoing" ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <Undo2 size={14} aria-hidden="true" />}
            Undo
            <kbd className="rounded bg-cream/15 px-1 text-[11px]">Z</kbd>
          </button>
        )}
        {state.phase === "waiting" && (
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-0 h-[3px] bg-cream/60 transition-[width] duration-200 ease-linear"
            style={{ width: `${(left / UNDO_MS) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}
