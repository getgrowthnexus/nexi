import type { Db } from "@nexi/db";
import { isOff, readSwitches } from "@nexi/shared";
import { getSetting, setSetting } from "./pipelines/brief";
import type { NexiQueue } from "./queue";

type Deps = {
  db: Db;
  queue: Pick<NexiQueue, "enqueue">;
  executor: { findReady: () => Promise<{ id: number; key: string }[]> };
  hasUnansweredChat: () => Promise<number[]>;
  /** Studio requests (ideas, scripts) waiting for Mahi. */
  studioRequests?: () => Promise<number[]>;
  /** YouTube numbers and comments (only when the owner set up Google). */
  youtube?: { sync: () => Promise<unknown>; hasNewComments: () => Promise<boolean>; everyMs: number };
  /** Client portal snapshot (only when PORTAL_MCP_URL and PORTAL_MCP_TOKEN are set). */
  portal?: { sync: () => Promise<unknown>; everyMs: number };
  isBridgeOnline: () => boolean;
  tz: () => Promise<string>;
  now?: () => Date;
  intervalMs?: number;
  /** Phase 2: picks the next coding task for the PC. */
  coding?: { tick: () => Promise<void> };
};

const DAILY_BRIEF_HOUR = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Local date (YYYY-MM-DD) and hour in the owner's timezone. */
function localParts(d: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/**
 * Turns rows the dashboard writes into queue jobs, and runs the daily 08:00 brief.
 * Every job has a singletonKey, so a tick can run as often as needed.
 */
export function createScheduler(deps: Deps) {
  const now = deps.now ?? (() => new Date());
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let lastYtSlot = -1;
  let lastPortalSlot = -1;

  async function tick() {
    const { db, queue } = deps;
    for (const r of await deps.executor.findReady()) {
      await queue.enqueue("approval_followup", { approvalId: r.id }, { singletonKey: r.key });
    }
    for (const id of await deps.hasUnansweredChat()) {
      await queue.enqueue("manager_chat", { chatId: id }, { singletonKey: `chat:${id}` });
    }
    for (const id of (await deps.studioRequests?.()) ?? []) {
      await queue.enqueue("youtube", { requestId: id }, { singletonKey: `yt:${id}` });
    }
    if (deps.youtube) {
      const slot = Math.floor(now().getTime() / deps.youtube.everyMs);
      if (slot !== lastYtSlot) {
        lastYtSlot = slot;
        await deps.youtube.sync().catch((e) => console.error("youtube sync failed", e));
        if (await deps.youtube.hasNewComments()) await queue.enqueue("youtube", { comments: true }, { singletonKey: `yt-comments:${slot}` });
      }
    }

    if (deps.portal) {
      const slot = Math.floor(now().getTime() / deps.portal.everyMs);
      if (slot !== lastPortalSlot) {
        lastPortalSlot = slot;
        await deps.portal.sync().catch((e) => console.error("portal sync failed", e));
      }
    }

    const req = await getSetting<{ since: string; requestedAt: string; source?: string }>(db, "briefRequest");
    if (req) await queue.enqueue("brief", { since: req.since, source: req.source ?? "visit" }, { singletonKey: `brief:${req.requestedAt}` });

    const t = now();
    const local = localParts(t, await deps.tz());
    // A switched-off brief is not marked as sent: it goes out once the switch is on again that day.
    const briefOff = isOff(readSwitches(await getSetting(db, "agentSwitches")), "brief", t);
    if (!briefOff && local.hour >= DAILY_BRIEF_HOUR && (await getSetting<string>(db, "lastDailyBrief")) !== local.date) {
      const since = new Date(t.getTime() - DAY_MS).toISOString();
      await queue.enqueue("brief", { since, source: "daily" }, { singletonKey: `daily-brief:${local.date}` });
      await setSetting(db, "lastDailyBrief", local.date);
    }

    await deps.coding?.tick().catch((e) => console.error("coding dispatch failed", e));
    await setSetting(db, "status", { bridgeOnline: deps.isBridgeOnline(), at: t.toISOString() });
  }

  return {
    tick,
    start() {
      timer = setInterval(async () => {
        if (running) return;
        running = true;
        try {
          await tick();
        } catch (e) {
          console.error("scheduler tick failed", e);
        } finally {
          running = false;
        }
      }, deps.intervalMs ?? 3000);
    },
    stop() {
      clearInterval(timer);
    },
  };
}
