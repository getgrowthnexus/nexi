"use client";
import { useEffect, useRef, useState } from "react";
import type { Brief, ChatLine, LiveStatus } from "@/lib/home-data";

const TZ = "Asia/Karachi";
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
};

function getRecognition(): SpeechRecognitionLike | null {
  const w = window as unknown as Record<string, (new () => SpeechRecognitionLike) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? new Ctor() : null;
}

export function HomeLive(props: { brief: Brief | null; chat: ChatLine[]; status: LiveStatus }) {
  const [brief, setBrief] = useState(props.brief);
  const [chat, setChat] = useState(props.chat);
  const [status, setStatus] = useState(props.status);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const lastId = useRef(props.chat.at(-1)?.id ?? 0);

  // Ask for a fresh brief once per page open.
  useEffect(() => {
    void fetch("/api/visit", { method: "POST" });
  }, []);

  useEffect(() => {
    const es = new EventSource(`/api/events?after=${lastId.current}&briefAt=${encodeURIComponent(props.brief?.createdAt ?? "")}`);
    es.addEventListener("chat", (e) => {
      const lines = JSON.parse((e as MessageEvent).data) as ChatLine[];
      setChat((prev) => {
        const seen = new Set(prev.map((l) => l.id));
        const merged = [...prev, ...lines.filter((l) => !seen.has(l.id))];
        lastId.current = merged.at(-1)?.id ?? lastId.current;
        return merged;
      });
    });
    es.addEventListener("status", (e) => setStatus(JSON.parse((e as MessageEvent).data) as LiveStatus));
    es.addEventListener("brief", (e) => setBrief(JSON.parse((e as MessageEvent).data) as Brief));
    return () => es.close();
  }, [props.brief?.createdAt]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setSending(true);
    const res = await fetch("/api/manager", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: body }) });
    setSending(false);
    if (res.ok) {
      const line = (await res.json()) as ChatLine;
      setChat((prev) => (prev.some((l) => l.id === line.id) ? prev : [...prev, line]));
      setText("");
    }
  }

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = getRecognition();
    if (!rec) return;
    rec.lang = "ur-PK";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const said = Array.from(ev.results).map((r) => r[0]?.transcript ?? "").join(" ");
      setText((t) => (t ? `${t} ${said}` : said));
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  const waitingForReply = chat.at(-1)?.role === "owner";

  return (
    <>
      <section aria-label="Status" className="flex flex-wrap gap-2 text-xs">
        <span className={`rounded-full px-2 py-1 ${status.bridgeOnline ? "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200" : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"}`}>
          {status.bridgeOnline ? "PC online" : "PC offline"}
        </span>
        {(["general", "coding"] as const).map((a) =>
          status.pausedUntil[a] ? (
            <span key={a} className="rounded-full bg-neutral-200 px-2 py-1 dark:bg-neutral-800">
              {a === "general" ? "General" : "Coding"} account paused until {fmt(status.pausedUntil[a]!)}
            </span>
          ) : null,
        )}
      </section>

      <section aria-labelledby="brief-heading" className="space-y-2">
        <h2 id="brief-heading" className="text-lg font-medium">
          Brief
        </h2>
        {brief ? (
          <div className="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
            <p className="mb-2 text-xs opacity-60">Updated {fmt(brief.createdAt)}</p>
            <p data-testid="brief-text" className="whitespace-pre-wrap text-sm leading-6">
              {brief.text}
            </p>
          </div>
        ) : (
          <p className="text-sm opacity-60">The Manager is preparing your first brief…</p>
        )}
      </section>

      <section aria-labelledby="chat-heading" className="space-y-3">
        <h2 id="chat-heading" className="text-lg font-medium">
          Ask the Manager
        </h2>
        <ol className="space-y-2" aria-live="polite">
          {chat.map((l) => (
            <li
              key={l.id}
              className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${l.role === "owner" ? "ml-auto bg-neutral-900 text-white dark:bg-white dark:text-neutral-900" : "bg-neutral-100 dark:bg-neutral-900"}`}
            >
              {l.body}
            </li>
          ))}
          {waitingForReply && <li className="text-xs opacity-60">Manager is thinking…</li>}
        </ol>
        <form onSubmit={send} className="flex gap-2">
          <input
            aria-label="Message to the Manager"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Kya update hai?"
            className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
          />
          <button
            type="button"
            onClick={toggleMic}
            aria-pressed={listening}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            className="rounded-md border border-neutral-300 px-3 text-sm dark:border-neutral-700"
          >
            {listening ? "■" : "🎤"}
          </button>
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="rounded-md bg-neutral-900 px-4 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-neutral-900"
          >
            Send
          </button>
        </form>
      </section>
    </>
  );
}
