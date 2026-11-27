import { accountsState, type Db } from "@nexi/db";
import { eq } from "drizzle-orm";

export type Account = "general" | "coding";

/** Thrown when Claude reports the subscription usage limit. resetAt = when the limit resets. */
export class UsageLimitError extends Error {
  constructor(public readonly resetAt: Date) {
    super(`Claude usage limit reached, resets at ${resetAt.toISOString()}`);
    this.name = "UsageLimitError";
  }
}

export type UsageGate = ReturnType<typeof createUsageGate>;

export function createUsageGate(db: Db, now: () => Date = () => new Date()) {
  return {
    /** The time the account is paused until, or null when it may run. */
    async isPaused(account: Account): Promise<Date | null> {
      const [row] = await db.select().from(accountsState).where(eq(accountsState.account, account));
      if (!row?.pausedUntil || row.pausedUntil <= now()) return null;
      return row.pausedUntil;
    },

    async pause(account: Account, until: Date): Promise<void> {
      await db
        .insert(accountsState)
        .values({ account, pausedUntil: until })
        .onConflictDoUpdate({ target: accountsState.account, set: { pausedUntil: until } });
    },
  };
}
