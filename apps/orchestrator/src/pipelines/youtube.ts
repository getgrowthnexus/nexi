import { approvals, auditLog, ytChannels, ytComments, ytIdeas, ytRequests, type Db } from "@nexi/db";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { runAgent as RunAgent } from "../agents/run-agent";
import { UsageLimitError } from "../usage-gate";

export const IdeaList = z.object({
  ideas: z
    .array(
      z.object({
        title: z.string().min(3).max(120),
        /** The first lines a viewer hears. */
        hook: z.string().min(3).max(400),
        /** Why it can work for this channel. */
        why: z.string().min(3).max(400),
      }),
    )
    .min(1)
    .max(8),
});

export const VideoScript = z.object({
  script: z.string().min(200).max(30000),
  titleOptions: z.array(z.string().min(3).max(120)).min(1).max(5),
  description: z.string().min(10).max(5000),
  thumbnailIdeas: z.array(z.string().min(3).max(300)).min(1).max(5),
});

type Deps = { db: Db; runAgent: typeof RunAgent };
type Channel = typeof ytChannels.$inferSelect;

function channelBlock(c: Channel) {
  return [
    `Channel: ${c.name}`,
    `Niche: ${c.niche}`,
    c.audience ? `Audience: ${c.audience}` : null,
    c.style ? `Style and length: ${c.style}` : null,
    `Language: ${c.language}`,
  ]
    .filter(Boolean)
    .join("\n");
}

async function audit(db: Db, action: string, target: string, details: Record<string, unknown>) {
  await db.insert(auditLog).values({ actor: "youtube", action, target, details });
}

/** Mahi's ideas: 5 new ones for the channel, never repeating titles it already has. */
async function writeIdeas(deps: Deps, req: typeof ytRequests.$inferSelect, channel: Channel) {
  const existing = await deps.db.select({ title: ytIdeas.title }).from(ytIdeas).where(eq(ytIdeas.channelId, channel.id)).orderBy(desc(ytIdeas.id)).limit(60);
  const input = [
    channelBlock(channel),
    "",
    "Give 5 new video ideas for this channel.",
    req.note ? `The owner's direction: ${req.note}` : null,
    existing.length ? `Ideas the channel already has (do not repeat them or near copies):\n${existing.map((e) => `- ${e.title}`).join("\n")}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n");
  const { data } = await deps.runAgent({ agent: "youtube", account: "coding", input, outputSchema: IdeaList }, { db: deps.db });
  const ideas = data!.ideas;
  await deps.db.insert(ytIdeas).values(ideas.map((i) => ({ channelId: channel.id, title: i.title, hook: i.hook, why: i.why })));
  await audit(deps.db, "youtube.ideas_ready", String(channel.id), { count: ideas.length, channel: channel.name });
}

async function writeScript(deps: Deps, req: typeof ytRequests.$inferSelect, channel: Channel) {
  const [idea] = req.ideaId ? await deps.db.select().from(ytIdeas).where(eq(ytIdeas.id, req.ideaId)) : [];
  if (!idea) throw new Error("The idea for this script is gone");
  await deps.db.update(ytIdeas).set({ status: "scripting", updatedAt: new Date() }).where(eq(ytIdeas.id, idea.id));
  const input = [
    channelBlock(channel),
    "",
    `Write the full script for this video.`,
    `Title: ${idea.title}`,
    `Hook: ${idea.hook}`,
    `Why it works: ${idea.why}`,
    req.note ? `The owner's direction: ${req.note}` : null,
    "",
    "Also give 3 title options, a YouTube description (2-3 short paragraphs plus 5-10 relevant hashtags at the end), and 3 thumbnail ideas (what is in the image and the 2-4 words of text on it).",
  ]
    .filter((l) => l !== null)
    .join("\n");
  const { data } = await deps.runAgent({ agent: "youtube", account: "coding", input, outputSchema: VideoScript }, { db: deps.db });
  const s = data!;
  await deps.db
    .update(ytIdeas)
    .set({ status: "scripted", script: s.script, extras: { titleOptions: s.titleOptions, description: s.description, thumbnailIdeas: s.thumbnailIdeas }, updatedAt: new Date() })
    .where(eq(ytIdeas.id, idea.id));
  await audit(deps.db, "youtube.script_ready", String(idea.id), { title: idea.title, channel: channel.name });
}

/** Pending requests the scheduler turns into jobs. */
export async function pendingStudioRequests(db: Db): Promise<number[]> {
  return (await db.select({ id: ytRequests.id }).from(ytRequests).where(eq(ytRequests.status, "pending"))).map((r) => r.id);
}

/**
 * Runs one Studio request. A usage limit is passed up so the queue waits and retries; any other
 * error marks the request (and the idea) failed with the reason, shown in Studio.
 */
export async function runStudioRequest(deps: Deps, requestId: number): Promise<void> {
  const { db } = deps;
  const [req] = await db.select().from(ytRequests).where(and(eq(ytRequests.id, requestId), eq(ytRequests.status, "pending")));
  if (!req) return;
  const [channel] = await db.select().from(ytChannels).where(eq(ytChannels.id, req.channelId));
  try {
    if (!channel) throw new Error("The channel is gone");
    if (req.kind === "ideas") await writeIdeas(deps, req, channel);
    else if (req.kind === "script") await writeScript(deps, req, channel);
    else throw new Error(`Unknown request kind ${req.kind}`);
    await db.update(ytRequests).set({ status: "done", doneAt: new Date() }).where(eq(ytRequests.id, req.id));
  } catch (err) {
    if (err instanceof UsageLimitError) {
      if (req.ideaId) await db.update(ytIdeas).set({ status: "new" }).where(and(eq(ytIdeas.id, req.ideaId), eq(ytIdeas.status, "scripting")));
      throw err;
    }
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await db.update(ytRequests).set({ status: "failed", error: message, doneAt: new Date() }).where(eq(ytRequests.id, req.id));
    if (req.ideaId) await db.update(ytIdeas).set({ status: "failed", updatedAt: new Date() }).where(eq(ytIdeas.id, req.ideaId));
    await audit(db, "youtube.failed", String(req.id), { kind: req.kind, error: message });
  }
}

export const CommentReplies = z.object({
  replies: z.array(
    z.object({
      id: z.number().int(),
      /** null = no reply (spam, hate, nothing to say). */
      reply: z.string().min(1).max(500).nullable(),
    }),
  ),
});

/** At most this many comments per channel per run, so one busy video cannot fill Home. */
export const COMMENTS_PER_RUN = 10;

/**
 * Mahi drafts replies to new viewer comments. Each reply becomes an approval card on Home; nothing is
 * posted until the owner approves it. Comments Mahi skips (or leaves out) are marked skipped.
 * Returns the ids of the approvals created.
 */
export async function draftCommentReplies(deps: Deps): Promise<number[]> {
  const { db } = deps;
  const created: number[] = [];
  const channels = await db.select().from(ytChannels);
  for (const channel of channels) {
    const batch = await db
      .select()
      .from(ytComments)
      .where(and(eq(ytComments.channelId, channel.id), eq(ytComments.status, "new")))
      .orderBy(asc(ytComments.publishedAt))
      .limit(COMMENTS_PER_RUN);
    if (!batch.length) continue;
    const input = [
      channelBlock(channel),
      "",
      "Draft a reply, as the channel, to each viewer comment below. Short, warm and human (1-2 sentences), in the comment's own language.",
      "Answer questions only with what you are sure of; never promise dates or new videos. Thank people who liked the video.",
      'Give reply null for spam, hate, links, bots, or comments that need no answer. Use the comment "id" numbers as given.',
      "",
      ...batch.map((c) => `id ${c.id} | video: ${c.videoTitle ?? c.videoId} | ${c.author}: ${c.text.slice(0, 800)}`),
    ].join("\n");
    const { data } = await deps.runAgent({ agent: "youtube", account: "coding", input, outputSchema: CommentReplies }, { db });
    const answers = new Map(data!.replies.map((r) => [r.id, r.reply]));
    for (const c of batch) {
      const reply = answers.get(c.id)?.trim();
      if (!reply) {
        await db.update(ytComments).set({ status: "skipped" }).where(eq(ytComments.id, c.id));
        continue;
      }
      const [a] = await db
        .insert(approvals)
        .values({
          kind: "yt_comment_reply",
          payload: { commentId: c.id, channelId: channel.id, ytCommentId: c.ytCommentId, text: reply, author: c.author, videoTitle: c.videoTitle },
          preview: reply,
          reason: `${c.author} on “${c.videoTitle ?? "a video"}”: ${c.text.replace(/\s+/g, " ").slice(0, 200)}`,
        })
        .returning({ id: approvals.id });
      await db.update(ytComments).set({ status: "drafted", approvalId: a!.id }).where(eq(ytComments.id, c.id));
      created.push(a!.id);
    }
    await audit(db, "youtube.comments_drafted", String(channel.id), { channel: channel.name, drafted: created.length, seen: batch.length });
  }
  return created;
}

/** True when some comment waits for Mahi. */
export async function hasNewComments(db: Db): Promise<boolean> {
  const [row] = await db.select({ id: ytComments.id }).from(ytComments).where(eq(ytComments.status, "new")).limit(1);
  return !!row;
}
