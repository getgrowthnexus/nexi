import "server-only";
import { getDb, settings } from "@nexi/db";
import { portalConfig, type PortalSnapshot } from "@nexi/shared";
import { inArray } from "drizzle-orm";

export type PortalState = {
  /** PORTAL_MCP_URL and PORTAL_MCP_TOKEN are set (the orchestrator reads the portal). */
  linked: boolean;
  /** The last good read, kept when a later read fails. */
  snapshot: PortalSnapshot | null;
  /** When the orchestrator last tried, and why it failed (null = it worked). */
  sync: { at: string; error: string | null } | null;
};

export async function portalState(): Promise<PortalState> {
  const rows = await getDb()
    .select()
    .from(settings)
    .where(inArray(settings.key, ["portalSnapshot", "portalSync"]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value ?? null;
  return { linked: portalConfig() !== null, snapshot: get("portalSnapshot") as PortalSnapshot | null, sync: get("portalSync") as PortalState["sync"] };
}
