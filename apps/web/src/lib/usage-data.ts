import "server-only";
import { accountsState, agentRuns, getDb } from "@nexi/db";
import { and, count, gte, inArray } from "drizzle-orm";
import { voicePrefs } from "./voice/service";
import { voiceUsage } from "./voice/budget";

/** Claude Pro limits count in 5-hour windows. */
const WINDOW_MS = 5 * 60 * 60 * 1000;

export type UsageView = {
  accounts: { account: "general" | "coding"; runs: number; restingUntil: string | null }[];
  voice: { used: number; cap: number };
};

/** What the owner has used: agent runs per Claude login in the last 5 hours, and this month's voice characters. */
export async function usageView(now = new Date()): Promise<UsageView> {
  const db = getDb();
  const [runs, states, voice, prefs] = await Promise.all([
    db
      .select({ account: agentRuns.account, n: count() })
      .from(agentRuns)
      .where(and(gte(agentRuns.startedAt, new Date(now.getTime() - WINDOW_MS)), inArray(agentRuns.account, ["general", "coding"])))
      .groupBy(agentRuns.account),
    db.select().from(accountsState),
    voiceUsage(db, now),
    voicePrefs(),
  ]);
  const accounts = (["general", "coding"] as const).map((account) => {
    const until = states.find((s) => s.account === account)?.pausedUntil;
    return {
      account,
      runs: Number(runs.find((r) => r.account === account)?.n ?? 0),
      restingUntil: until && until > now ? until.toISOString() : null,
    };
  });
  return { accounts, voice: { used: voice.chars, cap: prefs.cap } };
}
