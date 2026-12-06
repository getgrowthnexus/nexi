import "server-only";
import { auditLog, encrypt, getDb, integrations, ytChannels } from "@nexi/db";
import type { YtChannelInfo } from "@nexi/shared";
import { and, eq, isNull, sql } from "drizzle-orm";

export const YT_STATE_COOKIE = "nexi_yt_state";

/** Where Google sends the owner back. Must match the redirect URI saved in the Google app. */
export function youtubeRedirectUri(): string {
  return `${(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/youtube/callback`;
}

/**
 * Saves the Google login (refresh token encrypted, one row per Google account) and links each of its
 * YouTube channels to a Studio channel: the one already linked, else one with the same name, else a new one.
 */
export async function saveYouTubeLogin(refreshToken: string, channels: YtChannelInfo[]): Promise<number> {
  const db = getDb();
  const label = `YouTube · ${channels.map((c) => c.title).join(", ") || "no channel"}`.slice(0, 120);
  const existing = channels.length
    ? await db
        .select({ integrationId: ytChannels.integrationId })
        .from(ytChannels)
        .where(sql`${ytChannels.ytChannelId} in ${channels.map((c) => c.id)}`)
    : [];
  const reuse = existing.find((e) => e.integrationId)?.integrationId ?? null;
  const values = { kind: "youtube", label, login: channels[0]?.title ?? null, secretEnc: encrypt(refreshToken), last4: refreshToken.slice(-4) };
  let integrationId: number;
  if (reuse) {
    await db.update(integrations).set(values).where(eq(integrations.id, reuse));
    integrationId = reuse;
  } else {
    const [row] = await db.insert(integrations).values(values).returning({ id: integrations.id });
    integrationId = row!.id;
  }

  for (const c of channels) {
    const [linked] = await db.select({ id: ytChannels.id }).from(ytChannels).where(eq(ytChannels.ytChannelId, c.id));
    if (linked) {
      await db.update(ytChannels).set({ integrationId }).where(eq(ytChannels.id, linked.id));
      continue;
    }
    const [byName] = await db
      .select({ id: ytChannels.id })
      .from(ytChannels)
      .where(and(isNull(ytChannels.ytChannelId), sql`lower(${ytChannels.name}) = lower(${c.title})`));
    if (byName) {
      await db.update(ytChannels).set({ ytChannelId: c.id, integrationId }).where(eq(ytChannels.id, byName.id));
      continue;
    }
    const niche = c.description.replace(/\s+/g, " ").trim().slice(0, 300) || "Not described yet";
    await db
      .insert(ytChannels)
      .values({ name: c.title, niche, ytChannelId: c.id, integrationId })
      .onConflictDoUpdate({ target: ytChannels.name, set: { ytChannelId: c.id, integrationId } });
  }
  await db.insert(auditLog).values({ actor: "owner", action: "youtube.connected", target: String(integrationId), details: { channels: channels.map((c) => c.title).join(", ") } });
  return integrationId;
}
