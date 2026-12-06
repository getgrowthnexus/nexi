import { decrypt, integrations, ytChannels, ytComments, type ChannelStats, type Db } from "@nexi/db";
import { setSetting } from "./pipelines/brief";
import { accessToken, myChannels, periodStats, recentComments, recentVideos, replyToComment, type GoogleApp } from "@nexi/shared";
import { and, eq, isNotNull } from "drizzle-orm";

/** How often numbers and comments are read from YouTube (quota: ~10 units a channel each time). */
export const YT_SYNC_MS = 30 * 60 * 1000;
/** Comments older than this when first seen are not answered (a new link must not flood Home). */
export const COMMENT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type Deps = { db: Db; app: GoogleApp | null; fetchFn?: typeof fetch; now?: () => Date };

export type YouTubeSync = ReturnType<typeof createYouTubeSync>;

/** Reads linked channels' numbers and new comments, and posts approved replies. Never runs a Claude agent. */
export function createYouTubeSync({ db, app, fetchFn = fetch, now = () => new Date() }: Deps) {
  async function bearerFor(integrationId: number | null): Promise<string> {
    if (!app) throw new Error("YouTube is not set up (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)");
    if (!integrationId) throw new Error("This channel is not connected to YouTube");
    const [acc] = await db.select().from(integrations).where(eq(integrations.id, integrationId));
    if (!acc) throw new Error("The Google login for this channel was removed. Connect YouTube again.");
    return accessToken(app, decrypt(acc.secretEnc), fetchFn);
  }

  async function syncChannel(c: typeof ytChannels.$inferSelect) {
    const bearer = await bearerFor(c.integrationId);
    const info = (await myChannels(bearer, fetchFn)).find((x) => x.id === c.ytChannelId);
    if (!info) throw new Error("The Google login no longer reaches this channel");
    const recent = info.uploads ? await recentVideos(bearer, info.uploads, 6, fetchFn) : [];
    // Analytics can be refused on its own (new channels, missing scope); the rest still counts.
    const period = await periodStats(bearer, info.id, now(), 28, fetchFn).catch(() => null);
    const stats: ChannelStats = { subscribers: info.subscribers, views: info.views, videos: info.videos, period, recent };
    await db.update(ytChannels).set({ stats, statsAt: now() }).where(eq(ytChannels.id, c.id));

    const titles = new Map(recent.map((v) => [v.id, v.title]));
    const fresh = (await recentComments(bearer, info.id, fetchFn)).filter(
      (m) => m.replies === 0 && m.authorChannelId !== info.id && m.text.trim() && now().getTime() - Date.parse(m.publishedAt) < COMMENT_MAX_AGE_MS,
    );
    if (fresh.length)
      await db
        .insert(ytComments)
        .values(fresh.map((m) => ({ channelId: c.id, ytCommentId: m.id, videoId: m.videoId, videoTitle: titles.get(m.videoId) ?? null, author: m.author, text: m.text, publishedAt: new Date(m.publishedAt) })))
        .onConflictDoNothing();
  }

  return {
    enabled: () => app !== null,

    /** Every linked channel; one failing channel does not stop the others. Returns the errors. */
    async syncAll(): Promise<string[]> {
      const linked = await db.select().from(ytChannels).where(and(isNotNull(ytChannels.ytChannelId), isNotNull(ytChannels.integrationId)));
      const errors: string[] = [];
      for (const c of linked) {
        await syncChannel(c).catch((e) => errors.push(`${c.name}: ${e instanceof Error ? e.message : String(e)}`));
      }
      await setSetting(db, "ytSync", { at: now().toISOString(), errors });
      return errors;
    },

    /** Posts an approved reply under the viewer's comment. */
    async reply(channelId: number, ytCommentId: string, text: string): Promise<void> {
      const [c] = await db.select().from(ytChannels).where(eq(ytChannels.id, channelId));
      if (!c) throw new Error("The channel is gone");
      await replyToComment(await bearerFor(c.integrationId), ytCommentId, text, fetchFn);
    },
  };
}
