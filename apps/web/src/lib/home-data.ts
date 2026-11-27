import "server-only";
import { accountsState, approvals, chatMessages, getDb, settings } from "@nexi/db";
import { asc, count, eq, gt, inArray } from "drizzle-orm";

export type Brief = { text: string; createdAt: string; since: string; pending: number };
export type ChatLine = { id: number; role: "owner" | "manager"; body: string; createdAt: string };
export type LiveStatus = {
  bridgeOnline: boolean;
  statusAt: string | null;
  pausedUntil: { general: string | null; coding: string | null };
  pending: number;
};

async function setting<T>(key: string): Promise<T | undefined> {
  const [row] = await getDb().select().from(settings).where(eq(settings.key, key));
  return row?.value as T | undefined;
}

export async function putSetting(key: string, value: unknown) {
  await getDb().insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export const latestBrief = () => setting<Brief>("latestBrief");
export const latestMeeting = () => setting<unknown>("latestMeeting");

export async function chatAfter(afterId: number, limit = 50): Promise<ChatLine[]> {
  const rows = await getDb()
    .select()
    .from(chatMessages)
    .where(gt(chatMessages.id, afterId))
    .orderBy(asc(chatMessages.id))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, role: r.role, body: r.body, createdAt: r.createdAt.toISOString() }));
}

export async function liveStatus(): Promise<LiveStatus> {
  const db = getDb();
  const status = await setting<{ bridgeOnline: boolean; at: string }>("status");
  const paused = await db.select().from(accountsState).where(inArray(accountsState.account, ["general", "coding"]));
  const now = Date.now();
  const until = (a: string) => {
    const t = paused.find((p) => p.account === a)?.pausedUntil;
    return t && t.getTime() > now ? t.toISOString() : null;
  };
  const [{ n }] = (await db.select({ n: count() }).from(approvals).where(eq(approvals.status, "pending"))) as [{ n: number }];
  // The orchestrator refreshes status every few seconds; an old timestamp means it is down.
  const fresh = status && now - new Date(status.at).getTime() < 60_000;
  return {
    bridgeOnline: Boolean(fresh && status.bridgeOnline),
    statusAt: status?.at ?? null,
    pausedUntil: { general: until("general"), coding: until("coding") },
    pending: Number(n),
  };
}

/** Records this visit and asks the orchestrator for a brief covering everything since the previous one. */
export async function recordVisit(now = new Date()) {
  const previous = (await setting<string>("lastVisitAt")) ?? new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  await putSetting("briefRequest", { since: previous, requestedAt: now.toISOString() });
  await putSetting("lastVisitAt", now.toISOString());
}
