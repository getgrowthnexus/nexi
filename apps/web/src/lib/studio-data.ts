import "server-only";
import { getDb, settings, ytChannels, ytComments, ytIdeas, ytRequests, type ChannelStats, type ScriptExtras } from "@nexi/db";
import { googleApp } from "@nexi/shared";
import { and, asc, count, desc, eq, inArray, isNotNull } from "drizzle-orm";

export type StudioChannel = { id: number; name: string; niche: string; audience: string | null; style: string | null; language: string; ytChannelId: string | null; stats: ChannelStats | null; statsAt: string | null };
/** YouTube link state for the whole Studio. */
export type YouTubeState = { ready: boolean; connected: boolean; syncErrors: string[]; repliesWaiting: number };
export type StudioIdea = { id: number; title: string; hook: string; why: string; status: string; updatedAt: string };
export type StudioView = {
  channels: StudioChannel[];
  channel: StudioChannel | null;
  ideas: StudioIdea[];
  /** Mahi is writing new ideas for this channel right now. */
  ideasPending: boolean;
  /** The last failed request for this channel, if it is newer than any success. */
  lastError: string | null;
  youtube: YouTubeState;
};

async function youtubeState(): Promise<YouTubeState> {
  const db = getDb();
  const [[linked], [sync], [waiting]] = await Promise.all([
    db.select({ n: count() }).from(ytChannels).where(isNotNull(ytChannels.ytChannelId)),
    db.select().from(settings).where(eq(settings.key, "ytSync")),
    db.select({ n: count() }).from(ytComments).where(eq(ytComments.status, "drafted")),
  ]);
  const errors = ((sync?.value as { errors?: unknown } | undefined)?.errors ?? []) as string[];
  return { ready: googleApp() !== null, connected: Number(linked?.n ?? 0) > 0, syncErrors: Array.isArray(errors) ? errors : [], repliesWaiting: Number(waiting?.n ?? 0) };
}

export async function studioView(channelId: number | null): Promise<StudioView> {
  const db = getDb();
  const [rows, youtube] = await Promise.all([db.select().from(ytChannels).orderBy(asc(ytChannels.name)), youtubeState()]);
  const channels: StudioChannel[] = rows.map((c) => ({
    id: c.id,
    name: c.name,
    niche: c.niche,
    audience: c.audience,
    style: c.style,
    language: c.language,
    ytChannelId: c.ytChannelId,
    stats: c.stats ?? null,
    statsAt: c.statsAt?.toISOString() ?? null,
  }));
  const channel = channels.find((c) => c.id === channelId) ?? channels[0] ?? null;
  if (!channel) return { channels, channel: null, ideas: [], ideasPending: false, lastError: null, youtube };
  const [ideas, reqs] = await Promise.all([
    db.select().from(ytIdeas).where(and(eq(ytIdeas.channelId, channel.id), inArray(ytIdeas.status, ["new", "scripting", "scripted", "failed"]))).orderBy(desc(ytIdeas.id)),
    db.select().from(ytRequests).where(eq(ytRequests.channelId, channel.id)).orderBy(desc(ytRequests.id)).limit(1),
  ]);
  const last = reqs[0];
  return {
    channels,
    channel,
    ideas: ideas.map((i) => ({ id: i.id, title: i.title, hook: i.hook, why: i.why, status: i.status, updatedAt: i.updatedAt.toISOString() })),
    ideasPending: !!last && last.kind === "ideas" && last.status === "pending",
    lastError: last?.status === "failed" ? last.error : null,
    youtube,
  };
}

export async function studioIdea(id: number) {
  const db = getDb();
  const [row] = await db.select({ idea: ytIdeas, channel: ytChannels }).from(ytIdeas).innerJoin(ytChannels, eq(ytChannels.id, ytIdeas.channelId)).where(eq(ytIdeas.id, id));
  if (!row) return null;
  return { ...row.idea, extras: row.idea.extras as ScriptExtras | null, channel: row.channel };
}
