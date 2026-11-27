"use client";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, SendHorizontal, Square } from "lucide-react";
import { TEAM, toPlainText, type AgentId } from "@nexi/shared";
import type { Brief, ChatLine, LiveStatus } from "@/lib/home-data";
import { AgentAvatar } from "./agent-avatar";
import { SectionTitle } from "./brand";
import { SpeakButton } from "./speak-button";
import { speakLine } from "@/lib/audio-player";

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

/** What each live agent is doing, from the live status. */
function agentState(id: AgentId, s: LiveStatus): { text: string; ring: "online" | "idle" } {
  if (s.pausedUntil.general) return { text: `Resting until ${fmt(s.pausedUntil.general)}`, ring: "idle" };
  if (id === "whatsapp-client" && !s.bridgeOnline) return { text: "Waiting for your PC", ring: "idle" };
  return { text: "Ready", ring: "online" };
}

function TeamStrip({ status }: { status: LiveStatus }) {
  const live = TEAM.filter((a) => a.phase === 1);
  const later = TEAM.filter((a) => a.phase > 1);
  return (
    <section aria-labelledby="team-heading" className="rounded-band border border-line bg-paper p-4 shadow-soft">
      <h2 id="team-heading" className="sr-only">
        Your team
      </h2>
      <ul className="flex gap-3 overflow-x-auto pb-1">
        {live.map((a) => {
          const st = agentState(a.id, status);
          return (
            <li key={a.id} className="flex min-w-[168px] items-center gap-3 rounded-lg bg-cream px-3 py-3 transition-colors hover:bg-sand">
              <AgentAvatar id={a.id} size={38} ring={st.ring} />
              <div className="min-w-0">
                <p className="text-[14px] font-bold leading-tight">{a.name}</p>
                <p className="truncate text-[12px] text-ink-soft">{a.role}</p>
                <p className={`text-[11px] font-semibold ${st.ring === "online" ? "text-ok" : "text-warn"}`}>{st.text}</p>
              </div>
            </li>
          );
        })}
        <li className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-3">
          <span className="flex -space-x-2">
            {later.slice(0, 4).map((a) => (
              <span key={a.id} className="opacity-60 grayscale-[40%]">
                <AgentAvatar id={a.id} size={28} />
              </span>
            ))}
          </span>
          <p className="text-[12px] leading-tight text-ink-soft">
            {later.map((a) => a.name).join(", ")}
            <br />
            join in later phases
          </p>
        </li>
      </ul>
    </section>
  );
}

export function HomeLive(props: {
  brief: Brief | null;
  chat: ChatLine[];
  status: LiveStatus;
  approvals: React.ReactNode;
  stats: React.ReactNode;
  autoRead?: boolean;
}) {
  const [brief, setBrief] = useState(props.brief);
  const [chat, setChat] = useState(props.chat);
  const [status, setStatus] = useState(props.status);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const lastId = useRef(props.chat.at(-1)?.id ?? 0);
  const firstId = useRef(props.chat.at(-1)?.id ?? 0); // lines after this one are new and pop in
  const listRef = useRef<HTMLOListElement>(null);

  // Ask for a fresh brief once per page open.
  useEffect(() => {
    void fetch("/api/visit", { method: "POST" });
  }, []);

  useEffect(() => {
    const es = new EventSource(`/api/events?after=${lastId.current}&briefAt=${encodeURIComponent(props.brief?.createdAt ?? "")}`);
    es.addEventListener("chat", (e) => {
      const lines = JSON.parse((e as MessageEvent).data) as ChatLine[];
      if (props.autoRead) {
        const fresh = lines.filter((l) => l.role === "manager" && l.id > firstId.current).at(-1);
        if (fresh) void speakLine(`chat-${fresh.id}`, "manager", fresh.body).catch(() => {});
      }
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
  }, [props.brief?.createdAt, props.autoRead]);

  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [chat.length]);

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
    <div className="space-y-8">      <TeamStrip status={status} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-8">
          {props.approvals}

          <section aria-labelledby="chat-heading" className="rounded-band border border-line bg-paper shadow-soft">
            <div className="flex items-center gap-3 border-b border-line px-4 py-3">
              <AgentAvatar id="manager" size={34} ring="online" />
              <div>
                <h2 id="chat-heading" className="text-[15px] font-bold">
                  Ask Nexi
                </h2>
                <p className="text-[12px] text-ink-soft">She checks with the team and answers in Roman Urdu.</p>
              </div>
            </div>
            <ol ref={listRef} className="max-h-[420px] space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
              {chat.length === 0 && (
                <li className="text-[13px] text-ink-soft">Ask what happened today, what a client wants, or what is due this week.</li>
              )}
              {chat.map((l) =>
                l.role === "owner" ? (
                  <li key={l.id} className={`ml-auto max-w-[80%] whitespace-pre-wrap rounded-lg rounded-br-sm bg-ink px-4 py-2 text-[14px] leading-6 text-cream ${l.id > firstId.current ? "nexi-pop" : ""}`}>
                    {l.body}
                  </li>
                ) : (
                  <li key={l.id} className={`flex max-w-[88%] items-end gap-2 ${l.id > firstId.current ? "nexi-pop" : ""}`}>
                    <AgentAvatar id="manager" size={26} />
                    <span className="whitespace-pre-wrap rounded-lg rounded-bl-sm bg-sand px-4 py-2 text-[14px] leading-6">{toPlainText(l.body)}</span>
                    <SpeakButton id={`chat-${l.id}`} agent="manager" text={toPlainText(l.body)} compact ariaLabel="Listen to Nexi's reply" />
                  </li>
                ),
              )}
              {waitingForReply && (
                <li className="nexi-pop flex items-center gap-2 text-[12px] text-ink-soft">
                  <AgentAvatar id="manager" size={22} />
                  <span className="flex gap-1" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-rust/60" style={{ animationDelay: `${i * 120}ms` }} />
                    ))}
                  </span>
                  Nexi is thinking…
                </li>
              )}
            </ol>
            <form onSubmit={send} className="flex gap-2 border-t border-line p-3">
              <input
                id="nexi-chat-input"
                aria-label="Message to Nexi"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Kya update hai?"
                className="min-w-0 flex-1 rounded-md border border-line bg-cream px-3 py-3 text-[14px] placeholder:text-ink-soft/70"
              />
              <button
                type="button"
                onClick={toggleMic}
                aria-pressed={listening}
                aria-label={listening ? "Stop voice input" : "Start voice input"}
                className={`grid w-11 place-items-center rounded-md border ${listening ? "border-rust bg-rust text-on-rust" : "border-line text-ink-soft hover:text-ink"}`}
              >
                {listening ? <Square size={16} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
              </button>
              <button
                type="submit"
                disabled={sending || !text.trim()}
                aria-label="Send"
                className="grid w-11 place-items-center rounded-md bg-rust text-on-rust hover:bg-rust-deep disabled:opacity-40"
              >
                {sending ? <LoaderCircle size={18} aria-hidden="true" className="animate-spin" /> : <SendHorizontal size={18} aria-hidden="true" />}
              </button>
            </form>
          </section>
        </div>

        <aside className="space-y-8">          <section aria-labelledby="brief-heading">
            <SectionTitle id="brief-heading">Nexi&apos;s brief</SectionTitle>
            {brief ? (
              <div className="rounded-band border border-line bg-paper p-4 shadow-soft">
                <div className="mb-3 flex items-center gap-2 text-[12px] text-ink-soft">
                  <AgentAvatar id="manager" size={22} />
                  <span className="flex-1">Updated {fmt(brief.createdAt)}</span>
                  <SpeakButton id={`brief-${brief.createdAt}`} agent="manager" text={toPlainText(brief.text)} ariaLabel="Listen to the brief" />
                </div>
                <p data-testid="brief-text" className="whitespace-pre-wrap text-[14px] leading-6">
                  {toPlainText(brief.text)}
                </p>
              </div>
            ) : (
              <p className="rounded-band border border-dashed border-line p-4 text-[13px] text-ink-soft">Nexi is preparing your first brief.</p>
            )}
          </section>
          {props.stats}
        </aside>
      </div>
    </div>
  );
}
