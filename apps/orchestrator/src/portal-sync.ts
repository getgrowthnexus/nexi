import type { Db } from "@nexi/db";
import { portalSnapshot, type PortalConfig, type PortalSnapshot } from "@nexi/shared";
import { getSetting, setSetting } from "./pipelines/brief";

/** How often the client portal is read (4 read-only MCP calls each time). */
export const PORTAL_SYNC_MS = 10 * 60 * 1000;

export type PortalSyncState = { at: string; error: string | null };

type Deps = { db: Db; cfg: PortalConfig | null; fetchFn?: typeof fetch; now?: () => Date };

/**
 * Reads the portal (getgrowthnexus.com) through its MCP server with the read-only service token
 * and keeps the latest snapshot in settings. A failed read keeps the last good snapshot.
 */
export function createPortalSync({ db, cfg, fetchFn = fetch, now = () => new Date() }: Deps) {
  return {
    enabled: () => cfg !== null,

    async sync(): Promise<PortalSnapshot | null> {
      if (!cfg) return null;
      try {
        const snap = await portalSnapshot(cfg, fetchFn, now);
        await setSetting(db, "portalSnapshot", snap);
        await setSetting(db, "portalSync", { at: now().toISOString(), error: null } satisfies PortalSyncState);
        return snap;
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        await setSetting(db, "portalSync", { at: now().toISOString(), error } satisfies PortalSyncState);
        return (await getSetting<PortalSnapshot>(db, "portalSnapshot")) ?? null;
      }
    },
  };
}
