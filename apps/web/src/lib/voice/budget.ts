import { settings, type Db } from "@nexi/db";
import { eq, sql } from "drizzle-orm";

/** Owner's choice (2026-11-27): stays inside the pay-as-you-go plan's 10,000 monthly characters. */
export const DEFAULT_MONTHLY_CAP = 7_000;

/** M2: the saved cap, where 0 is a real choice (no voice). Anything unreadable falls back to the default. */
export function capFrom(value: unknown): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : DEFAULT_MONTHLY_CAP;
}

export class VoiceBudgetError extends Error {
  constructor(readonly used: number, readonly cap: number) {
    super(`Monthly voice limit reached (${used}/${cap} characters)`);
    this.name = "VoiceBudgetError";
  }
}

const monthOf = (d: Date) => d.toISOString().slice(0, 7);
type Usage = { month: string; chars: number };

export async function voiceUsage(db: Db, now = new Date()): Promise<Usage> {
  const [row] = await db.select().from(settings).where(eq(settings.key, "voiceUsage"));
  const u = row?.value as Usage | undefined;
  return u && u.month === monthOf(now) ? u : { month: monthOf(now), chars: 0 };
}

/**
 * Counts `n` characters against this month's cap before anything is sent to ElevenLabs.
 * Refuses (and counts nothing) when the request would pass the cap.
 */
export async function reserveChars(db: Db, n: number, now = new Date(), cap = DEFAULT_MONTHLY_CAP): Promise<Usage> {
  return db.transaction(async (tx) => {
    // Serialise concurrent reservations on the usage row.
    await tx.execute(sql`select pg_advisory_xact_lock(4206001)`);
    const [row] = await tx.select().from(settings).where(eq(settings.key, "voiceUsage"));
    const prev = row?.value as Usage | undefined;
    const current = prev && prev.month === monthOf(now) ? prev : { month: monthOf(now), chars: 0 };
    if (current.chars + n > cap) throw new VoiceBudgetError(current.chars, cap);
    const next = { month: current.month, chars: current.chars + n };
    await tx.insert(settings).values({ key: "voiceUsage", value: next }).onConflictDoUpdate({ target: settings.key, set: { value: next } });
    return next;
  });
}

/** Gives characters back when the request failed after reserving. */
export async function releaseChars(db: Db, n: number, now = new Date()): Promise<void> {
  // M3: under the same lock as reserveChars, so a release never overwrites a reservation made meanwhile.
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(4206001)`);
    const [row] = await tx.select().from(settings).where(eq(settings.key, "voiceUsage"));
    const prev = row?.value as Usage | undefined;
    if (!prev || prev.month !== monthOf(now)) return;
    const next = { month: prev.month, chars: Math.max(0, prev.chars - n) };
    await tx.update(settings).set({ value: next }).where(eq(settings.key, "voiceUsage"));
  });
}
