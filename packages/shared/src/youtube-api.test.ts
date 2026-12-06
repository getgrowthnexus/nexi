import { describe, expect, it } from "vitest";
import { accessToken, exchangeCode, googleApp, googleAuthUrl, myChannels, periodStats, recentComments, recentVideos, replyToComment, YouTubeApiError } from "./youtube-api";

const app = { clientId: "cid", clientSecret: "secret" };
type Call = { url: string; init?: RequestInit };

function fake(routes: Record<string, unknown>, calls: Call[] = [], status = 200) {
  return (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    const key = Object.keys(routes).find((k) => u.includes(k));
    return new Response(JSON.stringify(key ? routes[key] : { error: { message: "no route" } }), { status: key ? status : 404 });
  }) as typeof fetch;
}

describe("youtube-api", () => {
  it("reads the Google app from env only when both values are there", () => {
    expect(googleApp({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" })).toEqual({ clientId: "a", clientSecret: "b" });
    expect(googleApp({ GOOGLE_CLIENT_ID: "a" })).toBeNull();
  });

  it("the sign-in link asks for offline access, consent and the YouTube scopes", () => {
    const u = new URL(googleAuthUrl(app, "https://nexi.test/api/youtube/callback", "st8"));
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toBe("consent");
    expect(u.searchParams.get("state")).toBe("st8");
    expect(u.searchParams.get("scope")).toContain("youtube.force-ssl");
  });

  it("exchanges the code and refreshes; a missing refresh token is an error", async () => {
    const calls: Call[] = [];
    expect(await exchangeCode(app, "c1", "https://r", fake({ "oauth2.googleapis.com/token": { access_token: "a", refresh_token: "r" } }, calls))).toEqual({ accessToken: "a", refreshToken: "r" });
    expect(String(calls[0]!.init!.body)).toContain("grant_type=authorization_code");
    await expect(exchangeCode(app, "c1", "https://r", fake({ token: { access_token: "a" } }))).rejects.toBeInstanceOf(YouTubeApiError);
    expect(await accessToken(app, "r", fake({ token: { access_token: "fresh" } }))).toBe("fresh");
  });

  it("maps channels, videos, period stats and comments", async () => {
    const f = fake({
      "/channels": { items: [{ id: "UC1", snippet: { title: "Lost Empires" }, statistics: { subscriberCount: "1200", viewCount: "50000", videoCount: "12" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] },
      "/playlistItems": { items: [{ contentDetails: { videoId: "v1" } }] },
      "/videos": { items: [{ id: "v1", snippet: { title: "Nalanda", publishedAt: "2026-12-01T00:00:00Z" }, statistics: { viewCount: "900", likeCount: "80", commentCount: "12" } }] },
      "/reports": { rows: [[3000, 9000, 40, 2]] },
      "/commentThreads": { items: [{ snippet: { videoId: "v1", totalReplyCount: 0, topLevelComment: { id: "c1", snippet: { authorDisplayName: "Ayesha", authorChannelId: { value: "UCx" }, textOriginal: "Part 2 kab?", publishedAt: "2026-12-05T00:00:00Z" } } } }] },
    });
    expect((await myChannels("t", f))[0]).toMatchObject({ id: "UC1", title: "Lost Empires", subscribers: 1200, uploads: "UU1" });
    expect(await recentVideos("t", "UU1", 6, f)).toEqual([{ id: "v1", title: "Nalanda", publishedAt: "2026-12-01T00:00:00Z", views: 900, likes: 80, comments: 12 }]);
    expect(await periodStats("t", "UC1", new Date("2026-12-06"), 28, f)).toEqual({ views: 3000, minutesWatched: 9000, subscribersGained: 40, subscribersLost: 2 });
    expect(await recentComments("t", "UC1", f)).toEqual([{ id: "c1", videoId: "v1", author: "Ayesha", authorChannelId: "UCx", text: "Part 2 kab?", publishedAt: "2026-12-05T00:00:00Z", replies: 0 }]);
  });

  it("posting a reply sends the parent id; an API error carries Google's message", async () => {
    const calls: Call[] = [];
    expect(await replyToComment("t", "c1", "Jaldi!", fake({ "/comments": { id: "r1" } }, calls))).toBe("r1");
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({ snippet: { parentId: "c1", textOriginal: "Jaldi!" } });
    await expect(replyToComment("t", "c1", "x", fake({ "/comments": { error: { message: "quotaExceeded" } } }, [], 403))).rejects.toThrow("quotaExceeded");
  });
});
