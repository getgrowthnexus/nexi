import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { approvals, auditLog, decideApproval, encrypt, integrations, ytChannels, ytComments } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import { eq } from "drizzle-orm";
import { createApprovalExecutor } from "./execute-approval";
import { draftCommentReplies, hasNewComments } from "./pipelines/youtube";
import { createYouTubeSync } from "./youtube-sync";

beforeAll(() => {
  process.env.NEXI_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

const NOW = new Date("2026-12-06T10:00:00Z");
const app = { clientId: "cid", clientSecret: "secret" };

function google(calls: { url: string; body?: string }[] = [], over: Record<string, unknown> = {}) {
  const routes: Record<string, unknown> = {
    "oauth2.googleapis.com/token": { access_token: "fresh-token" },
    "/channels": { items: [{ id: "UC1", snippet: { title: "Lost Empires" }, statistics: { subscriberCount: "1200", viewCount: "50000", videoCount: "12" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] },
    "/playlistItems": { items: [{ contentDetails: { videoId: "v1" } }] },
    "/videos": { items: [{ id: "v1", snippet: { title: "Nalanda", publishedAt: "2026-12-01T00:00:00Z" }, statistics: { viewCount: "900" } }] },
    "/reports": { rows: [[3000, 9000, 40, 2]] },
    "/commentThreads": {
      items: [
        { snippet: { videoId: "v1", totalReplyCount: 0, topLevelComment: { id: "c-new", snippet: { authorDisplayName: "Ayesha", authorChannelId: { value: "UCx" }, textOriginal: "Part 2 kab aayega?", publishedAt: "2026-12-05T00:00:00Z" } } } },
        { snippet: { videoId: "v1", totalReplyCount: 2, topLevelComment: { id: "c-answered", snippet: { authorDisplayName: "B", textOriginal: "nice", publishedAt: "2026-12-05T00:00:00Z" } } } },
        { snippet: { videoId: "v1", totalReplyCount: 0, topLevelComment: { id: "c-mine", snippet: { authorDisplayName: "Lost Empires", authorChannelId: { value: "UC1" }, textOriginal: "Pinned", publishedAt: "2026-12-05T00:00:00Z" } } } },
        { snippet: { videoId: "v1", totalReplyCount: 0, topLevelComment: { id: "c-old", snippet: { authorDisplayName: "C", textOriginal: "old", publishedAt: "2026-10-01T00:00:00Z" } } } },
      ],
    },
    "/comments": { id: "reply-1" },
    ...over,
  };
  return (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, body: init?.body ? String(init.body) : undefined });
    const key = Object.keys(routes).find((k) => u.includes(k));
    return new Response(JSON.stringify(key ? routes[key] : {}), { status: key ? 200 : 404 });
  }) as typeof fetch;
}

async function setup() {
  const db = await createTestDb();
  const [acc] = await db.insert(integrations).values({ kind: "youtube", label: "YouTube", secretEnc: encrypt("refresh-1"), last4: "sh-1" }).returning();
  const [c] = await db.insert(ytChannels).values({ name: "Lost Empires", niche: "history", ytChannelId: "UC1", integrationId: acc!.id }).returning();
  return { db, channelId: c!.id };
}

describe("YouTube sync and comment replies", () => {
  it("saves the numbers and only new, unanswered, recent comments from other people", async () => {
    const { db, channelId } = await setup();
    const calls: { url: string; body?: string }[] = [];
    const sync = createYouTubeSync({ db, app, fetchFn: google(calls), now: () => NOW });
    expect(await sync.syncAll()).toEqual([]);
    expect(calls[0]!.body).toContain("refresh_token=refresh-1");
    const [c] = await db.select().from(ytChannels).where(eq(ytChannels.id, channelId));
    expect(c!.stats).toMatchObject({ subscribers: 1200, period: { views: 3000 }, recent: [{ title: "Nalanda", views: 900 }] });
    const comments = await db.select().from(ytComments);
    expect(comments.map((x) => x.ytCommentId)).toEqual(["c-new"]);
    expect(comments[0]).toMatchObject({ author: "Ayesha", videoTitle: "Nalanda", status: "new" });
    await sync.syncAll(); // the same comment is stored once
    expect(await db.select().from(ytComments)).toHaveLength(1);
  });

  it("a failing channel is reported, not thrown", async () => {
    const { db } = await setup();
    const sync = createYouTubeSync({ db, app, fetchFn: google([], { "/channels": { items: [] } }), now: () => NOW });
    expect(await sync.syncAll()).toEqual(["Lost Empires: The Google login no longer reaches this channel"]);
  });

  it("Mahi drafts a card per reply, skips the rest; approving posts it on YouTube once", async () => {
    const { db, channelId } = await setup();
    const [a] = await db.insert(ytComments).values({ channelId, ytCommentId: "c-new", videoId: "v1", videoTitle: "Nalanda", author: "Ayesha", text: "Part 2 kab aayega?", publishedAt: NOW }).returning();
    const [b] = await db.insert(ytComments).values({ channelId, ytCommentId: "c-spam", videoId: "v1", author: "Bot", text: "free money link", publishedAt: NOW }).returning();
    expect(await hasNewComments(db)).toBe(true);
    let seen = "";
    const runAgent = (async (o: { input: string; account: string }) => {
      seen = o.input;
      expect(o.account).toBe("coding");
      return { text: "", data: { replies: [{ id: a!.id, reply: "Shukriya Ayesha! Part 2 par kaam chal raha hai." }, { id: b!.id, reply: null }] } };
    }) as never;
    const ids = await draftCommentReplies({ db, runAgent });
    expect(seen).toContain("Ayesha: Part 2 kab aayega?");
    expect(ids).toHaveLength(1);
    expect(await hasNewComments(db)).toBe(false);
    const [card] = await db.select().from(approvals).where(eq(approvals.id, ids[0]!));
    expect(card).toMatchObject({ kind: "yt_comment_reply", preview: "Shukriya Ayesha! Part 2 par kaam chal raha hai." });
    expect(card!.reason).toContain("Ayesha on “Nalanda”");
    expect((await db.select().from(ytComments).where(eq(ytComments.id, b!.id)))[0]!.status).toBe("skipped");

    const calls: { url: string; body?: string }[] = [];
    const sync = createYouTubeSync({ db, app, fetchFn: google(calls), now: () => NOW });
    const executor = createApprovalExecutor({ db, bridge: { request: async () => ({ ok: true }) }, youtube: sync, undoMs: 0 });
    await decideApproval(db, card!.id, { decision: "approve" });
    await executor.execute(card!.id);
    await executor.execute(card!.id);
    const posts = calls.filter((c) => c.url.includes("/comments?"));
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0]!.body!)).toEqual({ snippet: { parentId: "c-new", textOriginal: "Shukriya Ayesha! Part 2 par kaam chal raha hai." } });
    expect((await db.select().from(ytComments).where(eq(ytComments.id, a!.id)))[0]!.status).toBe("replied");
    expect((await db.select().from(approvals).where(eq(approvals.id, card!.id)))[0]!.status).toBe("executed");
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "youtube.comment_replied"))).toHaveLength(1);
  });

  it("a reply YouTube refuses fails the card with Google's reason", async () => {
    const { db, channelId } = await setup();
    const [c] = await db.insert(ytComments).values({ channelId, ytCommentId: "c1", videoId: "v1", author: "A", text: "q", publishedAt: NOW, status: "drafted" }).returning();
    const [card] = await db.insert(approvals).values({ kind: "yt_comment_reply", payload: { commentId: c!.id, channelId, ytCommentId: "c1", text: "hi" }, preview: "hi", reason: "r", status: "approved", decidedAt: NOW }).returning();
    const refuse = (async (url: string | URL) =>
      String(url).includes("/comments?")
        ? new Response(JSON.stringify({ error: { message: "The comment is disabled" } }), { status: 403 })
        : new Response(JSON.stringify({ access_token: "t" }), { status: 200 })) as typeof fetch;
    const executor = createApprovalExecutor({ db, bridge: { request: async () => ({ ok: true }) }, youtube: createYouTubeSync({ db, app, fetchFn: refuse }), undoMs: 0 });
    await executor.execute(card!.id);
    const [row] = await db.select().from(approvals).where(eq(approvals.id, card!.id));
    expect(row).toMatchObject({ status: "failed", lastError: "The comment is disabled" });
  });
});
