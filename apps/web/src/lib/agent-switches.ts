import "server-only";
import { eq } from "drizzle-orm";
import { getDb, settings } from "@nexi/db";
import { readSwitches, type AgentSwitches } from "@nexi/shared";

/** Home's agent switches as saved (an absent entry means on). */
export async function agentSwitches(): Promise<AgentSwitches> {
  const [row] = await getDb().select().from(settings).where(eq(settings.key, "agentSwitches"));
  return readSwitches(row?.value);
}
