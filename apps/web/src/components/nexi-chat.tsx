"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  CircleHelp,
  Clapperboard,
  Code2,
  FileText,
  GraduationCap,
  LoaderCircle,
  Mic,
  Paperclip,
  Plus,
  Sparkles,
  Square,
  Users,
  X,
} from "lucide-react";
import { MAX_ATTACH_BYTES, splitAttachments, toPlainText, withAttachments } from "@nexi/shared";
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

/** One-tap questions the owner asks most, shown on the empty page. */
const QUICK = [
  { text: "Kya update hai?", hint: "Everything since you last looked" },
  { text: "Clients ne kya maanga?", hint: "What each client asked for" },
  { text: "Kya pending hai?", hint: "Decisions and open work" },
  { text: "Aaj kya hua?", hint: "Today, in short" },
];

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
          <div key={i} className="rounded-md border-l-2 border-rust bg-blush px-4 py-3">
            <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-rust-text">
              <CircleHelp size={14} aria-hidden="true" />
              {b.title}
            </p>
            <ul className="space-y-1">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2">
                  <span aria-hidden="true" className="mt-[11px] h-1 w-3 shrink-0 rounded-full bg-rust" />
                  <span>{it}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div key={i}>
            {b.title && <p className="mb-2 text-[13px] font-semibold text-ink-soft">{b.title}</p>}
            <ul className="space-y-1">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2">
                  <span aria-hidden="true" className="mt-[11px] h-1 w-3 shrink-0 rounded-full bg-line-strong" />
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

/** Starters the + menu puts in the box (the owner finishes the sentence). */
const STARTERS: { label: string; icon: typeof Plus; text: string }[] = [
  { label: "Video ideas from Mahi", icon: Clapperboard, text: "Mahi se ideas mangwao, channel: " },
  { label: "A coding task for Alice", icon: Code2, text: "Alice ke liye coding task, project: " },
  { label: "Ask Betsy to explain", icon: GraduationCap, text: "Betsy, simple words mein samjhao: " },
];

function Popover({ open, onClose, children, label, wide = false }: { open: boolean; onClose: () => void; children: React.ReactNode; label: string; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-30" aria-hidden="true" onMouseDown={onClose} />
      <div role="dialog" aria-label={label} className={`nexi-pop absolute bottom-full left-0 z-40 mb-2 max-h-[70vh] overflow-y-auto rounded-lg bg-paper p-1 shadow-pop ${wide ? "w-[360px]" : "w-[300px]"}`}>
        {children}
      </div>
    </>
  );
}

export type ChatHero = { date: string; hello: string; line: string; impact?: string; stats: { label: string; value: string }[] };

/**
 * Home is a conversation with Nexi, like a chat app: the brief opens it, messages fill the page, and a
 * big box at the bottom holds the tools (attach a text file, hand work to an agent, team switches,
 * tone, voice). With no messages yet, the greeting and the box sit in the middle of the page.
 */
export function NexiChat(props: {
  chat: ChatLine[];
  onSent: (line: ChatLine) => void;
  newAfter: number;
  hero: ChatHero;
  brief?: React.ReactNode;
  team?: React.ReactNode;
  tone: "playful" | "professional";
  topRight?: React.ReactNode;
}) {
  const { chat, onSent, newAfter } = props;
  const tz = useTimezone();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ name: string; content: string }[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [menu, setMenu] = useState<"plus" | "team" | null>(null);
  const [tone, setTone] = useState(props.tone);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const waitingForReply = chat.at(-1)?.role === "owner";
  const empty = chat.length === 0;

  // Follow the conversation to its end; the empty page stays at its top so the greeting shows.
  useEffect(() => {
    const el = listRef.current;
    if (el && chat.length) el.scrollTop = el.scrollHeight;
  }, [chat.length, waitingForReply]);

  // The box grows with the text, up to about eight lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 216)}px`;
  }, [text]);

  async function sendText(raw: string) {
    const typed = raw.trim();
    if ((!typed && !files.length) || sending) return;
    const body = withAttachments(typed, files);
    setSending(true);
    setError(null);
    const res = await fetch("/api/manager", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: body || "(see the attached file)" }) });
    setSending(false);
    if (!res.ok) return setError(res.status === 400 ? "That message is too long. Attach a smaller file." : "Could not send. Try again.");
    onSent((await res.json()) as ChatLine);
    setText("");
    setFiles([]);
  }

  async function attach(list: FileList | null) {
    setError(null);
    for (const f of Array.from(list ?? [])) {
      if (f.size > MAX_ATTACH_BYTES) {
        setError(`${f.name} is too big (max 60 KB). Paste the part that matters instead.`);
        continue;
      }
      const content = await f.text();
      // Binary files (images, PDFs) come out as noise: refuse them instead of sending garbage.
      if (/\u0000/.test(content) || /[\uFFFD]{3,}/.test(content)) {
        setError(`${f.name} is not a text file. Nexi can read text, CSV, JSON and code files for now.`);
        continue;
      }
      setFiles((prev) => [...prev.filter((p) => p.name !== f.name), { name: f.name, content }]);
    }
    if (fileRef.current) fileRef.current.value = "";
    inputRef.current?.focus();
  }

  async function switchTone() {
    const next = tone === "playful" ? "professional" : "playful";
    setTone(next);
    const res = await fetch("/api/settings/tone", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tone: next }) });
    if (!res.ok) setTone(tone);
  }

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = getRecognition();
    if (!rec) return setError("Voice input needs Chrome or Edge.");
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

  const toolBtn = "inline-flex h-8 items-center gap-2 rounded-md px-2 text-[12px] font-medium text-ink-soft hover:bg-sand hover:text-ink";

  const composer = (
    <div className="w-full">
      <form
        aria-label="Message Nexi"
        onSubmit={(e) => {
          e.preventDefault();
          void sendText(text);
        }}
        className="relative rounded-2xl bg-paper p-2 shadow-[0_0_0_1px_var(--line),0_8px_24px_-16px_#00000059] transition-shadow focus-within:shadow-[0_0_0_1px_var(--rust-fill),0_0_0_4px_var(--rust-tint)]"
      >
        {files.length > 0 && (
          <ul aria-label="Attached files" className="mb-2 flex flex-wrap gap-2 px-1">
            {files.map((f) => (
              <li key={f.name} className="inline-flex items-center gap-2 rounded-md bg-sand py-1 pl-3 pr-1 text-[12px]">
                <FileText size={14} aria-hidden="true" />
                <span className="max-w-[200px] truncate font-medium">{f.name}</span>
                <span className="text-ink-soft">{Math.ceil(f.content.length / 1000)} KB</span>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((p) => p.filter((x) => x.name !== f.name))} className="grid h-6 w-6 place-items-center rounded-full hover:bg-line">
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={inputRef}
          id="nexi-chat-input"
          aria-label="Message to Nexi"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void sendText(text);
            }
          }}
          placeholder="Nexi se kuch bhi poochein, ya kaam dein…"
          className="block max-h-[216px] w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-7 outline-none placeholder:text-ink-soft"
        />
        <div className="mt-1 flex items-center gap-1">
          <div className="relative">
            <button type="button" aria-label="More" aria-expanded={menu === "plus"} onClick={() => setMenu(menu === "plus" ? null : "plus")} className="grid h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-sand hover:text-ink">
              <Plus size={18} aria-hidden="true" />
            </button>
            <Popover open={menu === "plus"} onClose={() => setMenu(null)} label="Add to the message">
              <button
                type="button"
                onClick={() => {
                  setMenu(null);
                  fileRef.current?.click();
                }}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-[13px] hover:bg-sand"
              >
                <Paperclip size={16} aria-hidden="true" />
                <span className="flex-1">
                  <span className="block font-medium">Attach a file</span>
                  <span className="block text-[11px] text-ink-soft">Text, CSV, JSON or code, up to 60 KB</span>
                </span>
              </button>
              <p className="mx-2 mt-1 border-t border-line px-1 pb-1 pt-3 text-[12px] text-ink-soft">Hand work to the team</p>
              {STARTERS.map((st) => (
                <button
                  key={st.label}
                  type="button"
                  onClick={() => {
                    setMenu(null);
                    setText(st.text);
                    requestAnimationFrame(() => {
                      const el = inputRef.current;
                      el?.focus();
                      el?.setSelectionRange(st.text.length, st.text.length);
                    });
                  }}
                  className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-[13px] font-medium hover:bg-sand"
                >
                  <st.icon size={16} aria-hidden="true" />
                  {st.label}
                </button>
              ))}
            </Popover>
          </div>
          <input ref={fileRef} type="file" multiple className="hidden" aria-label="Choose files" onChange={(e) => void attach(e.target.files)} />
          {props.team && (
            <div className="relative">
              <button type="button" aria-expanded={menu === "team"} onClick={() => setMenu(menu === "team" ? null : "team")} className={toolBtn}>
                <Users size={15} aria-hidden="true" />
                <span className="hidden sm:inline">Team</span>
              </button>
              <Popover open={menu === "team"} onClose={() => setMenu(null)} label="Team switches" wide>
                {props.team}
              </Popover>
            </div>
          )}
          <button type="button" onClick={() => void switchTone()} aria-label={`Nexi's tone: ${tone}. Switch`} title="Nexi's tone" className={toolBtn}>
            <Sparkles size={15} aria-hidden="true" />
            <span className="hidden sm:inline">{tone === "playful" ? "Playful" : "Professional"}</span>
          </button>
          <span className="flex-1" />
          <button
            type="button"
            onClick={toggleMic}
            aria-pressed={listening}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${listening ? "bg-rust-deep text-white" : "text-ink-soft hover:bg-sand hover:text-ink"}`}
          >
            {listening ? <Square size={15} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
          </button>
          <button
            type="submit"
            disabled={sending || (!text.trim() && !files.length)}
            aria-label="Send"
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${sending || text.trim() || files.length ? "nexi-orb text-on-rust shadow-[0_6px_16px_-6px_var(--rust-fill)] hover:brightness-110" : "bg-sand text-ink-soft"}`}
          >
            {sending ? <LoaderCircle size={17} aria-hidden="true" className="animate-spin" /> : <ArrowUp size={18} aria-hidden="true" />}
          </button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-2 px-4 text-[12px] text-rust-deep">
          {error}
        </p>
      )}
    </div>
  );

  return (
    <section aria-label="Ask Nexi" className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar: the day on the left, page actions on the right. No rule under it; space does the work. */}
      <div className="flex h-14 shrink-0 items-center gap-2 px-4 sm:px-6">
        <p className="flex-1 truncate text-[13px] text-ink-soft">{props.hero.date}</p>
        {props.topRight}
      </div>

      <div ref={listRef} className="nexi-noscroll min-h-0 flex-1 overflow-y-auto px-4 sm:px-8">
        {/* One column. Avatars hang in a 48px gutter so every line of text shares one left edge. */}
        <div className={`mx-auto flex w-full max-w-[760px] flex-col pb-6 ${empty ? "min-h-full justify-center" : "pt-6"}`}>
          <header className="sm:pl-12">
            <h1 className="nexi-display text-[32px] sm:text-[40px]">{props.hero.hello}</h1>
            <p className="mt-3 max-w-[62ch] text-[15px] leading-7 text-ink-soft">
              <span className="text-ink">{props.hero.line}</span>{" "}
              <span aria-label="At a glance">{props.hero.stats.map((st) => `${st.value} ${st.label}`).join(", ")}.</span>
              {props.hero.impact && (
                <>
                  {" "}
                  <a href="/activity" data-testid="impact-line" className="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-ink">
                    {props.hero.impact}
                  </a>
                </>
              )}
            </p>
          </header>

          <div className="mt-8 space-y-8">
            {props.brief}

            {!empty && (
              <ol className="space-y-8" aria-live="polite">
                {chat.map((l) => {
                  if (l.role === "owner") {
                    const { text: said, files: att } = splitAttachments(l.body);
                    return (
                      <li key={l.id} className={`ml-auto flex max-w-[80%] flex-col items-end gap-1 ${l.id > newAfter ? "nexi-pop" : ""}`}>
                        {att.map((f) => (
                          <span key={f} className="inline-flex items-center gap-2 rounded-md border border-line bg-paper px-3 py-2 text-[12px] font-medium">
                            <FileText size={14} aria-hidden="true" />
                            {f}
                          </span>
                        ))}
                        {said && <span className="whitespace-pre-wrap rounded-2xl rounded-br-sm bg-sand px-4 py-3 text-[15px] leading-7 text-ink">{said}</span>}
                        <time className="text-[11px] tabular-nums text-ink-soft" dateTime={l.createdAt}>
                          {stamp(l.createdAt, tz)}
                        </time>
                      </li>
                    );
                  }
                  return (
                    <li key={l.id} className={`grid grid-cols-[28px_1fr] gap-x-4 sm:grid-cols-[32px_1fr] ${l.id > newAfter ? "nexi-pop" : ""}`}>
                      <AgentAvatar id="manager" size={28} />
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-[13px]">
                          <span className="font-semibold">Nexi</span>
                          <time className="tabular-nums text-ink-soft" dateTime={l.createdAt}>
                            {stamp(l.createdAt, tz)}
                          </time>
                          <SpeakButton id={`chat-${l.id}`} agent="manager" text={toPlainText(l.body)} compact ariaLabel="Listen to Nexi's reply" />
                        </p>
                        <div className="mt-1 text-[15px] leading-7">
                          <NexiReply body={l.body} />
                        </div>
                      </div>
                    </li>
                  );
                })}
                {waitingForReply && (
                  <li className="nexi-pop grid grid-cols-[28px_1fr] items-center gap-x-4 text-[13px] text-ink-soft sm:grid-cols-[32px_1fr]">
                    <AgentAvatar id="manager" size={28} />
                    <span className="flex items-center gap-2">
                      <span className="flex gap-1" aria-hidden="true">
                        {[0, 1, 2].map((i) => (
                          <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-rust" style={{ animationDelay: `${i * 120}ms` }} />
                        ))}
                      </span>
                      Nexi is thinking…
                    </span>
                  </li>
                )}
              </ol>
            )}
          </div>
        </div>
      </div>

      {/* The composer is docked to the bottom of the sheet, aligned to the same text column. */}
      <div className="relative shrink-0 bg-cream px-4 pb-4 pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:-top-8 before:h-8 before:bg-gradient-to-t before:from-cream before:to-transparent sm:px-8">
        <div className="mx-auto w-full max-w-[760px] sm:pl-12">
          {empty && (
            <ul aria-label="Suggestions" className="mb-3 flex flex-wrap gap-2">
              {QUICK.map((q) => (
                <li key={q.text}>
                  <button
                    type="button"
                    disabled={sending}
                    title={q.hint}
                    onClick={() => void sendText(q.text)}
                    className="rounded-md border border-line bg-paper px-3 py-1 text-[13px] text-ink-soft hover:border-line-strong hover:text-ink disabled:opacity-50"
                  >
                    {q.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {composer}
        </div>
      </div>
    </section>
  );
}
