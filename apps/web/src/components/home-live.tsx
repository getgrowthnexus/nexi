"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Inbox as InboxIcon, ListTodo, MessagesSquare, Users, Wallet, type LucideIcon } from "lucide-react";
import { toPlainText, type AgentSwitches } from "@nexi/shared";
import type { Brief, ChatLine, LiveStatus } from "@/lib/home-data";
import type { CodingTaskView } from "@/lib/coding-data";
import { buildInbox, countByTab, filterTab, keepPosition, type InboxTab } from "@/lib/inbox";
import type { UsageView } from "@/lib/usage-data";
import { speakLine } from "@/lib/audio-player";
import type { ApprovalView } from "./approval-card";
import type { NeedsOwnerView } from "./needs-owner-card";
import { InboxDetail, InboxList } from "./inbox";
import { NexiChat, NexiReply } from "./nexi-chat";
import { SpeakButton } from "./speak-button";
import { TeamPanel } from "./team-controls";
import { stamp, useTimezone } from "./timezone";

type Phone = "inbox" | "chat" | "team";

/** Icons for the at-a-glance numbers, in the order the page sends them. */
const GLANCE_ICONS: LucideIcon[] = [Users, ListTodo, CalendarClock, Wallet];

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

function BriefDetail({ brief }: { brief: Brief | null }) {
  const tz = useTimezone();
  return (
    <section aria-labelledby="brief-heading" className="min-h-0 overflow-y-auto">
      <p className="text-[12px] text-ink-soft">{brief ? `Updated ${stamp(brief.createdAt, tz)}` : "Not ready yet"}</p>
      <div className="mt-2 flex items-center gap-3">
        <h3 id="brief-heading" className="flex-1 text-[22px] font-bold tracking-[-0.03em]">
          Nexi&apos;s brief
        </h3>
        {brief && <SpeakButton id={`brief-${brief.createdAt}`} agent="manager" text={toPlainText(brief.text)} ariaLabel="Listen to the brief" />}
      </div>
      {brief ? (
        <div data-testid="brief-text" className="mt-4 rounded-2xl bg-blush p-5 text-[14px] leading-7">
          <NexiReply body={brief.text} />
        </div>
      ) : (
        <p className="mt-4 text-[14px] text-ink-soft">Nexi is preparing your first brief.</p>
      )}
    </section>
  );
}

/**
 * Home as a calm pro tool: on the left a roomy list of everything waiting (brief pinned on top), on the
 * right the selected item and the Nexi chat under it. The page never scrolls; columns scroll inside.
 * Phones switch between Decide, Nexi and Team.
 */
export function HomeLive(props: {
  greeting: { date: string; hello: string; line: string; impact?: string };
  meeting: React.ReactNode;
  stats: { label: string; value: string }[];
  brief: Brief | null;
  chat: ChatLine[];
  status: LiveStatus;
  approvals: ApprovalView[];
  needs: NeedsOwnerView[];
  coding: CodingTaskView[];
  switches: AgentSwitches;
  usage: UsageView;
  autoRead?: boolean;
}) {
  const [brief, setBrief] = useState(props.brief);
  const [chat, setChat] = useState(props.chat);
  const [status, setStatus] = useState(props.status);
  const [phone, setPhone] = useState<Phone>("inbox");
  const [phoneDetail, setPhoneDetail] = useState(false);
  const lastId = useRef(props.chat.at(-1)?.id ?? 0);
  const [firstId] = useState(() => props.chat.at(-1)?.id ?? 0); // lines after this one are new and pop in
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  // ---- inbox selection ----
  const all = useMemo(() => buildInbox(props.approvals, props.needs, props.coding), [props.approvals, props.needs, props.coding]);
  const counts = countByTab(all);
  const [tab, setTab] = useState<InboxTab>("all");
  const items = filterTab(all, tab);
  const keys = items.map((i) => i.key);
  const [index, setIndex] = useState(0);
  const [briefOpen, setBriefOpen] = useState(all.length === 0);
  const prevKeys = useRef(keys);
  const joined = keys.join(",");
  useEffect(() => {
    // After a decision the list refreshes: stay on the item that took the decided one's place.
    setIndex((i) => keepPosition(prevKeys.current, keys, i));
    prevKeys.current = keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keys is derived from joined
  }, [joined]);
  const pos = Math.min(index, Math.max(items.length - 1, 0));
  const current = items[pos];
  const move = (d: number) => {
    setBriefOpen(false);
    setIndex(() => (items.length ? (pos + d + items.length) % items.length : 0));
  };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const card = document.querySelector("[data-inbox-current]");
      const press = (action: string) => (card?.querySelector(`[data-action="${action}"]`) as HTMLElement | null)?.click();
      const k = e.key.toLowerCase();
      if (k === "arrowright" || k === "arrowdown" || k === "j") move(1);
      else if (k === "arrowleft" || k === "arrowup" || k === "k") move(-1);
      else if (k === "a" && !briefOpen) press("approve");
      else if (k === "r" && !briefOpen) press("reject");
      else if (k === "e" && !briefOpen) press("edit");
      else if (k === "l" && !briefOpen) press("later");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- live updates ----
  useEffect(() => {
    void fetch("/api/visit", { method: "POST" }); // ask for a fresh brief once per page open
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

  const phoneTab = (id: Phone, label: string, Icon: typeof InboxIcon, badge?: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={phone === id}
      onClick={() => {
        setPhone(id);
        setPhoneDetail(false);
      }}
      className={`flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2 text-[13px] font-medium transition-colors ${
        phone === id ? "bg-rust text-on-rust shadow-soft" : "text-ink-soft hover:text-ink"
      }`}
    >
      <Icon size={15} aria-hidden="true" /> {label}
      {!!badge && <span className="rounded-full bg-rust px-2 text-[11px] font-semibold text-on-rust">{badge}</span>}
    </button>
  );

  const showList = phone === "inbox" && !phoneDetail ? "flex" : "hidden";
  const showRight = phone === "chat" || (phone === "inbox" && phoneDetail) ? "flex" : "hidden";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div role="tablist" aria-label="Home panels" className="nexi-raised flex gap-1 rounded-full p-1 lg:hidden">
        {phoneTab("inbox", "Decide", InboxIcon, all.length)}
        {phoneTab("chat", "Nexi", MessagesSquare)}
        {phoneTab("team", "Team", Users)}
      </div>

      <div className="grid min-h-0 flex-1 gap-10 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)] xl:gap-16">
        {/* Left: greeting, filters, list */}
        <div className={`${showList} min-h-0 flex-col lg:flex`}>
          <header className="mb-10">
            <p className="text-[12px] text-ink-soft">{props.greeting.date}</p>
            <h1 className="mt-2 text-[34px] font-extrabold leading-[1.05] tracking-[-0.05em]">{props.greeting.hello}</h1>
            <p className="mt-2 text-[14px] text-ink-soft">
              {props.greeting.line}
              {props.greeting.impact && (
                <>
                  {" "}
                  <Link href="/activity" data-testid="impact-line" className="font-medium text-ink underline-offset-4 hover:underline">
                    {props.greeting.impact}
                  </Link>
                </>
              )}
            </p>
            <div className="mt-6">{props.meeting}</div>
            <ul className="mt-8 grid grid-cols-2 gap-3" aria-label="At a glance">
              {props.stats.map((s, i) => {
                const Icon = GLANCE_ICONS[i] ?? ListTodo;
                return (
                  <li key={s.label} className="nexi-raised flex items-center gap-3 rounded-[22px] px-4 py-4">
                    <Icon size={16} aria-hidden="true" className="shrink-0 text-ink-soft" />
                    <span className="min-w-0">
                      <span className="block truncate text-[18px] font-extrabold tracking-[-0.03em] tabular-nums">{s.value}</span>
                      <span className="block truncate text-[11px] text-ink-soft">{s.label}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </header>
          <InboxList
            items={items}
            counts={counts}
            tab={tab}
            onTab={(t) => {
              setTab(t);
              setIndex(0);
              setBriefOpen(false);
            }}
            selected={pos}
            briefOpen={briefOpen}
            onSelect={(i) => {
              setIndex(i);
              setBriefOpen(false);
              setPhoneDetail(true);
            }}
            onBrief={() => {
              setBriefOpen(true);
              setPhoneDetail(true);
            }}
            briefAt={brief?.createdAt ?? null}
            now={now}
          />
        </div>

        {/* Right: the selected item, then Nexi */}
        <div className={`${showRight} min-h-0 flex-col gap-8 lg:flex`}>
          <div className={`${phone === "chat" ? "hidden" : "flex"} max-h-[55%] min-h-0 flex-col nexi-raised rounded-band p-8 lg:flex`}>
            {briefOpen ? (
              <BriefDetail brief={brief} />
            ) : (
              <InboxDetail item={current} position={pos} total={items.length} onMove={move} onBack={() => setPhoneDetail(false)} />
            )}
          </div>
          <div className={`${phone === "inbox" ? "hidden" : "flex"} min-h-0 flex-1 flex-col lg:flex`}>
            <NexiChat chat={chat} newAfter={firstId} onSent={(line) => setChat((prev) => (prev.some((l) => l.id === line.id) ? prev : [...prev, line]))} />
          </div>
        </div>

        {/* Phones: the team switches (desktop has them in the sidebar) */}
        {phone === "team" && (
          <div className="min-h-0 space-y-4 overflow-y-auto lg:hidden">
            <TeamPanel status={status} switches={props.switches} usage={props.usage} />
          </div>
        )}
      </div>
    </div>
  );
}
