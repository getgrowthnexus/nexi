"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Inbox as InboxIcon, MessagesSquare, PanelRightClose, Users } from "lucide-react";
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
import { AgentAvatar } from "./agent-avatar";
import { SpeakButton } from "./speak-button";
import { TeamPanel } from "./team-controls";
import { stamp, useTimezone } from "./timezone";

type Phone = "chat" | "inbox" | "team";

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** How much of a long brief shows before "Read all" (px). */
const BRIEF_FOLD = 112;

/** Nexi's brief opens the conversation, as her first message of the day. */
function BriefCard({ brief }: { brief: Brief | null }) {
  const tz = useTimezone();
  const textRef = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = textRef.current;
    setLong(!!el && el.scrollHeight > BRIEF_FOLD + 24);
  }, [brief?.text]);
  return (
    <section aria-labelledby="brief-heading" className="grid grid-cols-[28px_1fr] gap-x-4 sm:grid-cols-[32px_1fr]">
      <AgentAvatar id="manager" size={28} />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 id="brief-heading" className="flex flex-wrap items-baseline gap-x-2 text-[13px] font-semibold">
            Nexi&apos;s brief
            <span className="font-normal tabular-nums text-ink-soft">{brief ? `Updated ${stamp(brief.createdAt, tz)}` : "Not ready yet"}</span>
          </h2>
          {brief && <SpeakButton id={`brief-${brief.createdAt}`} agent="manager" text={toPlainText(brief.text)} compact ariaLabel="Listen to the brief" />}
        </div>
        {brief ? (
          <>
            <div
              ref={textRef}
              data-testid="brief-text"
              className={`relative mt-1 overflow-hidden text-[14px] leading-6 ${long && !open ? "[mask-image:linear-gradient(to_bottom,black_60%,transparent)]" : ""}`}
              style={long && !open ? { maxHeight: BRIEF_FOLD } : undefined}
            >
              <NexiReply body={brief.text} />
            </div>
            {long && (
              <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-3 rounded-sm text-[13px] font-medium text-rust-text underline-offset-4 hover:underline">
                {open ? "Show less" : "Read all"}
              </button>
            )}
          </>
        ) : (
          <p className="mt-3 text-[14px] text-ink-soft">Nexi is preparing your first brief.</p>
        )}
      </div>
    </section>
  );
}

/**
 * Home on the portal's dashboard layout: the greeting (date, hello, one line on what needs you), a row of KPI
 * tiles, then one card with the conversation with Nexi and, on its right, everything waiting for a decision
 * (a column that can be closed; a drawer below xl). Phones switch between Nexi, Decide and Team.
 */
export function HomeLive(props: {
  greeting: { date: string; hello: string; line: string; impact?: string };
  meeting: React.ReactNode;
  tiles: React.ReactNode;
  brief: Brief | null;
  chat: ChatLine[];
  status: LiveStatus;
  approvals: ApprovalView[];
  needs: NeedsOwnerView[];
  coding: CodingTaskView[];
  switches: AgentSwitches;
  usage: UsageView;
  tone: "playful" | "professional";
  autoRead?: boolean;
}) {
  const [brief, setBrief] = useState(props.brief);
  const [chat, setChat] = useState(props.chat);
  const [status, setStatus] = useState(props.status);
  const [phone, setPhone] = useState<Phone>("chat");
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
  // The rail starts open when something waits; on smaller screens it is a drawer, opened by the button.
  const [railOpen, setRailOpen] = useState(all.length > 0);
  const [drawer, setDrawer] = useState(false);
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
  const move = (d: number) => setIndex(() => (items.length ? (pos + d + items.length) % items.length : 0));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const card = document.querySelector("[data-inbox-current]");
      const press = (action: string) => (card?.querySelector(`[data-action="${action}"]`) as HTMLElement | null)?.click();
      const k = e.key.toLowerCase();
      if (k === "escape" && drawer) setDrawer(false);
      else if (k === "arrowright" || k === "arrowdown" || k === "j") move(1);
      else if (k === "arrowleft" || k === "arrowup" || k === "k") move(-1);
      else if (k === "a") press("approve");
      else if (k === "r") press("reject");
      else if (k === "e") press("edit");
      else if (k === "l") press("later");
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
      onClick={() => setPhone(id)}
      className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium transition-colors ${
        phone === id ? "bg-blush font-semibold text-rust-text" : "text-ink-soft hover:text-ink"
      }`}
    >
      <Icon size={15} aria-hidden="true" /> {label}
      {!!badge && <span className="rounded-full bg-rust px-2 text-[11px] font-semibold tabular-nums text-on-rust">{badge}</span>}
    </button>
  );

  const team = <TeamPanel status={status} switches={props.switches} usage={props.usage} />;

  // The decisions toggle (desktop: opens or closes the rail; smaller screens: the drawer).
  const toggle = (
    <button
      type="button"
      aria-expanded={railOpen || drawer}
      onClick={() => {
        if (window.matchMedia("(min-width: 1280px)").matches) setRailOpen((o) => !o);
        else setDrawer((o) => !o);
      }}
      className={`hidden h-10 items-center gap-2 rounded-md px-4 text-[13.5px] font-semibold lg:inline-flex ${
        all.length ? "bg-rust text-on-rust hover:bg-rust-hover" : "border border-line bg-paper text-ink-soft hover:text-ink"
      }`}
    >
      <InboxIcon size={15} aria-hidden="true" />
      {all.length ? `${all.length} ${all.length === 1 ? "decision" : "decisions"}` : "Decisions"}
    </button>
  );

  const rail = (
    <div className="nexi-noscroll flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-cream px-5">
        <h2 id="approvals-heading" className="flex flex-1 items-baseline gap-2 text-[15px] font-bold tracking-[-0.01em]">
          Waiting for you
          <span className="text-[13px] font-medium tabular-nums text-ink-soft">{all.length}</span>
        </h2>
        <button
          type="button"
          aria-label="Close decisions"
          onClick={() => {
            setRailOpen(false);
            setDrawer(false);
          }}
          className="hidden h-8 w-8 place-items-center rounded-md text-ink-soft hover:bg-sand hover:text-ink lg:grid"
        >
          <PanelRightClose size={16} aria-hidden="true" />
        </button>
      </div>
      {items.length > 0 && (
        <div className="mx-4 mt-4 rounded-lg border border-line bg-cream p-4">
          <InboxDetail item={current} position={pos} total={items.length} onMove={move} />
        </div>
      )}
      <div className="px-4 pb-4 pt-6">
      <InboxList
        items={items}
        counts={counts}
        tab={tab}
        onTab={(t) => {
          setTab(t);
          setIndex(0);
        }}
        selected={pos}
        onSelect={(i) => setIndex(i)}
        now={now}
      />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
      {/* The portal's page heading: the day as an eyebrow, the greeting, one line on what needs you. */}
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-[6px] text-[12px] font-medium text-ink-soft">{props.greeting.date}</p>
          <h2 className="text-[24px] font-bold leading-[1.2] tracking-[-0.02em] text-ink">{props.greeting.hello}</h2>
          <p className="mt-[6px] max-w-[600px] text-[14px] leading-[1.6] text-ink-soft">
            <span className="font-medium text-ink">{props.greeting.line}</span>
            {props.greeting.impact && (
              <>
                {" "}
                <a href="/activity" data-testid="impact-line" className="underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-ink">
                  {props.greeting.impact}
                </a>
              </>
            )}
          </p>
        </div>
        {toggle}
      </header>

      {/* Numbers at a glance, as the portal's KPI row. */}
      <div className="hidden shrink-0 sm:block">{props.tiles}</div>

      <div role="tablist" aria-label="Home panels" className="flex shrink-0 gap-1 rounded-lg border border-line bg-paper p-1 lg:hidden">
        {phoneTab("chat", "Nexi", MessagesSquare)}
        {phoneTab("inbox", "Decide", InboxIcon, all.length)}
        {phoneTab("team", "Team", Users)}
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-paper">
        {/* The conversation with Nexi. */}
        <div className={`${phone === "chat" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col lg:flex`}>
          <NexiChat
            chat={chat}
            newAfter={firstId}
            onSent={(line) => setChat((prev) => (prev.some((l) => l.id === line.id) ? prev : [...prev, line]))}
            brief={<BriefCard brief={brief} />}
            tone={props.tone}
            topRight={props.meeting}
          />
        </div>

        {/* Decisions: a column on wide screens, a drawer below that, a tab on phones. */}
        {drawer && <div className="fixed inset-0 z-30 bg-black/40 xl:hidden" aria-hidden="true" onClick={() => setDrawer(false)} />}
        <aside
          aria-labelledby="approvals-heading"
          className={`min-h-0 flex-col bg-paper ${phone === "inbox" ? "flex flex-1" : "hidden"} lg:w-[440px] lg:flex-none lg:border-l lg:border-line ${
            drawer ? "lg:fixed lg:inset-y-0 lg:right-0 lg:z-40 lg:flex lg:shadow-pop" : "lg:hidden"
          } ${railOpen ? "xl:static xl:flex xl:shadow-none" : "xl:hidden"}`}
        >
          {rail}
        </aside>

        {/* Phones: the team switches (desktop has them in the sidebar and the chat box). */}
        {phone === "team" && <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 lg:hidden">{team}</div>}
      </div>
    </div>
  );
}
