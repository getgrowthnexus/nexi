import "server-only";
import { getDb, ytChannels, ytIdeas, ytRequests, type ScriptExtras } from "@nexi/db";
import { and, asc, desc, eq, inArray } from "drizzle-orm";

export type StudioChannel = { id: number; name: string; niche: string; audience: string | null; style: string | null; language: string };
export type StudioIdea = { id: number; title: string; hook: string; why: string; status: string; updatedAt: string };
export type StudioView = {
  channels: StudioChannel[];
  channel: StudioChannel | null;
  ideas: StudioIdea[];
  /** Mahi is writing new ideas for this channel right now. */
  ideasPending: boolean;
  /** The last failed request for this channel, if it is newer than any success. */
  lastError: string | null;
};

export async function studioView(channelId: number | null): Promise<StudioView> {
  const db = getDb();
  const channels = await db.select().from(ytChannels).orderBy(asc(ytChannels.name));
  const channel = channels.find((c) => c.id === channelId) ?? channels[0] ?? null;
  if (!channel) return { channels, channel: null, ideas: [], ideasPending: false, lastError: null };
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
  };
}

export async function studioIdea(id: number) {
  const db = getDb();
  const [row] = await db.select({ idea: ytIdeas, channel: ytChannels }).from(ytIdeas).innerJoin(ytChannels, eq(ytChannels.id, ytIdeas.channelId)).where(eq(ytIdeas.id, id));
  if (!row) return null;
  return { ...row.idea, extras: row.idea.extras as ScriptExtras | null, channel: row.channel };
}
