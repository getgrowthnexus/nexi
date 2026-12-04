"use client";
import { useEffect, useRef, useState } from "react";
import { Inbox as InboxIcon, MessagesSquare, Newspaper } from "lucide-react";
import { TEAM, toPlainText, type AgentId } from "@nexi/shared";
import type { Brief, ChatLine, LiveStatus } from "@/lib/home-data";
import { speakLine } from "@/lib/audio-player";
import { AgentAvatar } from "./agent-avatar";
import { NexiChat, NexiReply } from "./nexi-chat";
import { SpeakButton } from "./speak-button";
import { stamp, useTimezone } from "./timezone";

/** What each live agent is doing, from the live status. */
function agentState(id: AgentId, s: LiveStatus, tz: string): { text: string; ring: "online" | "idle" } {
  if (s.pausedUntil.general) return { text: `Resting until ${stamp(s.pausedUntil.general, tz)}`, ring: "idle" };
  if (id === "whatsapp-client" && !s.bridgeOnline) return { text: "Waiting for your PC", ring: "idle" };
  return { text: "Ready", ring: "online" };
}

function TeamList({ status }: { status: LiveStatus }) {
  const tz = useTimezone();
  const live = TEAM.filter((a) => a.phase === 1);
  const later = TEAM.filter((a) => a.phase > 1);
  return (
    <section aria-labelledby="team-heading" className="rounded-band border border-line bg-paper p-3 shadow-soft">
      <h2 id="team-heading" className="mb-2 px-1 text-[12px] font-bold uppercase tracking-wide text-ink-soft">
        Your team
      </h2>
      <ul className="grid grid-cols-2 gap-1">
        {live.map((a) => {
          const st = agentState(a.id, status, tz);
          return (
            <li key={a.id} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1" title={`${a.name}, ${a.role}`}>
              <AgentAvatar id={a.id} size={28} ring={st.ring} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold leading-tight">{a.name}</p>
                <p className={`truncate text-[11px] font-semibold ${st.ring === "online" ? "text-ok" : "text-warn"}`}>{st.text}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 truncate px-1 text-[11px] text-ink-soft">{later.map((a) => a.name).join(", ")} join in later phases</p>
    </section>
  );
}

type Panel = "inbox" | "chat" | "side";

/**
 * Home without page scrolling: three panels (decisions, Nexi chat, brief) that each scroll inside.
 * Wide screens show all three; medium screens keep decisions and switch chat/brief; phones switch all.
 */
export function HomeLive(props: {
  brief: Brief | null;
  chat: ChatLine[];
  status: LiveStatus;
  inbox: React.ReactNode;
  stats: React.ReactNode;
  waiting: number;
  autoRead?: boolean;
}) {
  const tz = useTimezone();
  const [brief, setBrief] = useState(props.brief);
  const [chat, setChat] = useState(props.chat);
  const [status, setStatus] = useState(props.status);
  const [phone, setPhone] = useState<Panel>("inbox");
  const [right, setRight] = useState<"chat" | "side">("chat");
  const lastId = useRef(props.chat.at(-1)?.id ?? 0);
  const [firstId] = useState(() => props.chat.at(-1)?.id ?? 0); // lines after this one are new and pop in

  // Ask for a fresh brief once per page open.
  useEffect(() => {
    void fetch("/api/visit", { method: "POST" });
  }, []);

  useEffect(() => {
    const es = new EventSource(`/api/events?after=${lastId.current}&briefAt=${encodeURIComponent(props.brief?.createdAt ?? "")}`);
    es.addEventListener("chat", (e) => {
      const lines = JSON.parse((e as MessageEvent).data) as ChatLine[];
      if (props.autoRead) {
        const fresh = lines.filter((l) => l.role === "manager" && l.id > firstId).at(-1);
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
  }, [props.brief?.createdAt, props.autoRead, firstId]);

  const show = (p: Panel) => {
    const onPhone = phone === p ? "flex" : "hidden";
    if (p === "inbox") return `${onPhone} lg:flex`;
    return `${onPhone} ${right === p ? "lg:flex" : "lg:hidden"} xl:flex`;
  };

  const switchBtn = (active: boolean) =>
    `flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-[13px] font-semibold transition-colors ${
      active ? "bg-ink text-cream" : "text-ink-soft hover:text-ink"
    }`;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Phones and tablets: one panel at a time. */}
      <div role="tablist" aria-label="Home panels" className="flex gap-1 rounded-lg border border-line bg-paper p-1 lg:hidden">
        <button type="button" role="tab" aria-selected={phone === "inbox"} onClick={() => setPhone("inbox")} className={switchBtn(phone === "inbox")}>
          <InboxIcon size={16} aria-hidden="true" /> Decide
          {props.waiting > 0 && <span className="rounded-full bg-rust px-2 text-[11px] font-bold text-on-rust">{props.waiting}</span>}
        </button>
        <button type="button" role="tab" aria-selected={phone === "chat"} onClick={() => setPhone("chat")} className={switchBtn(phone === "chat")}>
          <MessagesSquare size={16} aria-hidden="true" /> Nexi
        </button>
        <button type="button" role="tab" aria-selected={phone === "side"} onClick={() => setPhone("side")} className={switchBtn(phone === "side")}>
          <Newspaper size={16} aria-hidden="true" /> Brief
        </button>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_300px]">
        <div className={`${show("inbox")} min-h-0 flex-col`}>{props.inbox}</div>

        <div className={`${show("chat")} min-h-0 flex-col gap-3`}>
          <RightSwitch right={right} setRight={setRight} cls={switchBtn} />
          <NexiChat chat={chat} newAfter={firstId} onSent={(line) => setChat((prev) => (prev.some((l) => l.id === line.id) ? prev : [...prev, line]))} />
        </div>

        <aside className={`${show("side")} min-h-0 flex-col gap-3`}>
          <RightSwitch right={right} setRight={setRight} cls={switchBtn} />
          <TeamList status={status} />
          <section aria-labelledby="brief-heading" className="flex min-h-0 flex-1 flex-col rounded-band border border-line bg-paper shadow-soft">
            <header className="flex items-center gap-2 border-b border-line px-4 py-3">
              <AgentAvatar id="manager" size={22} />
              <div className="min-w-0 flex-1">
                <h2 id="brief-heading" className="text-[14px] font-bold">
                  Nexi&apos;s brief
                </h2>
                {brief && <p className="text-[11px] text-ink-soft">Updated {stamp(brief.createdAt, tz)}</p>}
              </div>
              {brief && <SpeakButton id={`brief-${brief.createdAt}`} agent="manager" text={toPlainText(brief.text)} ariaLabel="Listen to the brief" />}
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {brief ? (
                <div data-testid="brief-text" className="text-[13px] leading-6">
                  <NexiReply body={brief.text} />
                </div>
              ) : (
                <p className="text-[13px] text-ink-soft">Nexi is preparing your first brief.</p>
              )}
            </div>
          </section>
          {props.stats}
        </aside>
      </div>
    </div>
  );
}

/** Medium screens (one side column): switch between the chat and the brief. Hidden elsewhere. */
function RightSwitch({ right, setRight, cls }: { right: "chat" | "side"; setRight: (r: "chat" | "side") => void; cls: (a: boolean) => string }) {
  return (
    <div className="hidden gap-1 rounded-lg border border-line bg-paper p-1 lg:flex xl:hidden">
      <button type="button" aria-pressed={right === "chat"} onClick={() => setRight("chat")} className={cls(right === "chat")}>
        <MessagesSquare size={16} aria-hidden="true" /> Nexi
      </button>
      <button type="button" aria-pressed={right === "side"} onClick={() => setRight("side")} className={cls(right === "side")}>
        <Newspaper size={16} aria-hidden="true" /> Brief
      </button>
    </div>
  );
}
