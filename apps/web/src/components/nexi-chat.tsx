"use client";
import { useEffect, useRef, useState } from "react";
import { CircleHelp, LoaderCircle, Mic, SendHorizontal, Square } from "lucide-react";
import { toPlainText } from "@nexi/shared";
import type { ChatLine } from "@/lib/home-data";
import { parseNexiReply } from "@/lib/nexi-reply";
import { AgentAvatar } from "./agent-avatar";
import { SpeakButton } from "./speak-button";
import { stamp, useTimezone } from "./timezone";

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

/** One-tap questions the owner asks most. */
const QUICK = ["Kya update hai?", "Aaj kya hua?", "Kya pending hai?", "Clients ne kya maanga?"];

/** Nexi's reply laid out: paragraphs, titled lists, and the decision list as its own card. */
export function NexiReply({ body }: { body: string }) {
  return (
    <div className="space-y-3">
      {parseNexiReply(body).map((b, i) =>
        b.type === "text" ? (
          <p key={i} className="whitespace-pre-wrap">
            {b.text}
          </p>
        ) : b.decision ? (
          <div key={i} className="rounded-md border border-rust-tint bg-blush px-3 py-2">
            <p className="mb-1 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-rust">
              <CircleHelp size={14} aria-hidden="true" />
              {b.title}
            </p>
            <ul className="space-y-1">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rust" />
                  <span>{it}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div key={i}>
            {b.title && <p className="mb-1 text-[13px] font-semibold">{b.title}</p>}
            <ul className="space-y-1">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2">
                  <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-soft/60" />
                  <span>{it}</span>
                </li>
              ))}
            </ul>
          </div>
        ),
      )}
    </div>
  );
}

/** The "Ask Nexi" chat: a fixed panel that scrolls inside, with the input pinned to the bottom. */
export function NexiChat({ chat, onSent, newAfter }: { chat: ChatLine[]; onSent: (line: ChatLine) => void; newAfter: number }) {
  const tz = useTimezone();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const waitingForReply = chat.at(-1)?.role === "owner";

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length, waitingForReply]);

  // The box grows with the text, up to about five lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  async function sendText(body: string) {
    body = body.trim();
    if (!body || sending) return;
    setSending(true);
    const res = await fetch("/api/manager", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: body }) });
    setSending(false);
    if (res.ok) {
      onSent((await res.json()) as ChatLine);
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

  return (
    <section aria-labelledby="chat-heading" className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 pb-3">
        <AgentAvatar id="manager" size={28} ring="online" />
        <div className="min-w-0 flex-1">
          <h2 id="chat-heading" className="text-[14px] font-semibold">
            Ask Nexi
          </h2>
          <p className="truncate text-[12px] text-ink-soft">
            {waitingForReply ? "Typing…" : "She checks with the team and answers in Roman Urdu."}
          </p>
        </div>
      </header>

      <ol ref={listRef} className="min-h-0 flex-1 space-y-5 overflow-y-auto py-2 pr-1" aria-live="polite">
        {chat.length === 0 && (
          <li className="flex h-full flex-col items-center justify-center py-8 text-center">
            <svg width="120" height="72" viewBox="0 0 120 72" fill="none" aria-hidden="true" className="text-ink-soft">
              <rect x="8" y="10" width="64" height="30" rx="15" stroke="currentColor" strokeOpacity="0.35" />
              <rect x="20" y="22" width="28" height="4" rx="2" fill="currentColor" fillOpacity="0.35" />
              <rect x="48" y="34" width="64" height="30" rx="15" stroke="currentColor" strokeOpacity="0.6" />
              <rect x="60" y="46" width="40" height="4" rx="2" fill="currentColor" fillOpacity="0.6" />
              <circle cx="104" cy="16" r="3" fill="currentColor" fillOpacity="0.6" />
            </svg>
            <p className="mt-4 text-[14px] font-medium text-ink">Ask Nexi anything</p>
            <p className="mt-1 max-w-xs text-[13px] text-ink-soft">What happened today, what a client wants, or what is due this week.</p>
          </li>
        )}
        {chat.map((l) =>
          l.role === "owner" ? (
            <li key={l.id} className={`ml-auto flex max-w-[85%] flex-col items-end gap-1 ${l.id > newAfter ? "nexi-pop" : ""}`}>
              <span className="whitespace-pre-wrap rounded-3xl rounded-br-md bg-sand px-4 py-2 text-[14px] leading-6">{l.body}</span>
              <time className="text-[11px] text-ink-soft" dateTime={l.createdAt}>
                {stamp(l.createdAt, tz)}
              </time>
            </li>
          ) : (
            <li key={l.id} className={`flex max-w-[92%] items-start gap-2 ${l.id > newAfter ? "nexi-pop" : ""}`}>
              <AgentAvatar id="manager" size={28} />
              <div className="min-w-0 flex-1">
                <div className="rounded-3xl rounded-tl-md bg-paper px-5 py-4 text-[14px] leading-7">
                  <NexiReply body={l.body} />
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <time className="text-[11px] text-ink-soft" dateTime={l.createdAt}>
                    {stamp(l.createdAt, tz)}
                  </time>
                  <SpeakButton id={`chat-${l.id}`} agent="manager" text={toPlainText(l.body)} compact ariaLabel="Listen to Nexi's reply" />
                </div>
              </div>
            </li>
          ),
        )}
        {waitingForReply && (
          <li className="nexi-pop flex items-center gap-2 text-[12px] text-ink-soft">
            <AgentAvatar id="manager" size={22} />
            <span className="flex gap-1 rounded-full bg-paper px-3 py-2" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-rust/60" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </span>
            Nexi is thinking…
          </li>
        )}
      </ol>

      <div className="pt-3">
        <div className="mb-3 flex gap-2 overflow-x-auto">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sending}
              onClick={() => void sendText(q)}
              className="shrink-0 rounded-full border border-line px-3 py-1 text-[12px] font-medium text-ink-soft hover:border-ink-soft hover:text-ink disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendText(text);
          }}
          className="flex items-end gap-2 rounded-[28px] border border-line bg-paper p-2 pl-3 focus-within:border-ink-soft"
        >
          <textarea
            ref={inputRef}
            id="nexi-chat-input"
            aria-label="Message to Nexi"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sendText(text);
              }
            }}
            placeholder="Kya update hai?"
            className="max-h-[132px] min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-[14px] leading-6 outline-none placeholder:text-ink-soft/70"
          />
          <button
            type="button"
            onClick={toggleMic}
            aria-pressed={listening}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${listening ? "bg-rust text-on-rust" : "text-ink-soft hover:bg-sand hover:text-ink"}`}
          >
            {listening ? <Square size={16} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
          </button>
          <button
            type="submit"
            disabled={sending || !text.trim()}
            aria-label="Send"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rust text-on-rust hover:bg-rust-hover disabled:opacity-40"
          >
            {sending ? <LoaderCircle size={18} aria-hidden="true" className="animate-spin" /> : <SendHorizontal size={18} aria-hidden="true" />}
          </button>
        </form>
      </div>
    </section>
  );
}
