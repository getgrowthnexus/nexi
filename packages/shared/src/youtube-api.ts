/**
 * The few YouTube and Google OAuth calls Nexi makes, with plain fetch. The owner signs in on Google's own
 * page; Nexi keeps only the refresh token (encrypted in `integrations`) and asks for a short-lived access
 * token before each use. Base URLs can be pointed at a fake server in tests.
 */
export const YT_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  // Replying to comments.
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

export class YouTubeApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "YouTubeApiError";
  }
}

export type GoogleApp = { clientId: string; clientSecret: string };
type Fetch = typeof fetch;

const urls = () => ({
  auth: process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
  token: process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
  api: process.env.YOUTUBE_API_URL ?? "https://www.googleapis.com/youtube/v3",
  analytics: process.env.YOUTUBE_ANALYTICS_URL ?? "https://youtubeanalytics.googleapis.com/v2",
});

/** The Google app's id and secret from the environment, or null when the owner has not set them up. */
export function googleApp(env: Record<string, string | undefined> = process.env): GoogleApp | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function googleAuthUrl(app: GoogleApp, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: YT_SCOPES.join(" "),
    access_type: "offline",
    // Always ask, so Google sends a refresh token every time.
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${urls().auth}?${q}`;
}

async function readError(res: Response): Promise<string> {
  const j = (await res.json().catch(() => null)) as { error?: { message?: string } | string; error_description?: string } | null;
  if (!j) return `Google answered ${res.status}`;
  if (typeof j.error === "string") return j.error_description ? `${j.error}: ${j.error_description}` : j.error;
  return j.error?.message ?? `Google answered ${res.status}`;
}

async function token(body: Record<string, string>, f: Fetch): Promise<{ access_token: string; refresh_token?: string }> {
  const res = await f(urls().token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
  if (!res.ok) throw new YouTubeApiError(res.status, await readError(res));
  return (await res.json()) as { access_token: string; refresh_token?: string };
}

/** Swaps the code from Google's redirect for tokens. */
export async function exchangeCode(app: GoogleApp, code: string, redirectUri: string, f: Fetch = fetch): Promise<{ accessToken: string; refreshToken: string }> {
  const t = await token({ code, client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }, f);
  if (!t.refresh_token) throw new YouTubeApiError(400, "Google sent no refresh token");
  return { accessToken: t.access_token, refreshToken: t.refresh_token };
}

export async function accessToken(app: GoogleApp, refreshToken: string, f: Fetch = fetch): Promise<string> {
  return (await token({ refresh_token: refreshToken, client_id: app.clientId, client_secret: app.clientSecret, grant_type: "refresh_token" }, f)).access_token;
}

async function get<T>(base: string, path: string, params: Record<string, string>, bearer: string, f: Fetch): Promise<T> {
  const res = await f(`${base}${path}?${new URLSearchParams(params)}`, { headers: { authorization: `Bearer ${bearer}`, accept: "application/json" } });
  if (!res.ok) throw new YouTubeApiError(res.status, await readError(res));
  return (await res.json()) as T;
}

export type YtChannelInfo = { id: string; title: string; description: string; subscribers: number; views: number; videos: number; uploads: string | null };

const num = (v: unknown) => (v === undefined || v === null ? 0 : Number(v) || 0);

/** The channels of the signed-in Google account. */
export async function myChannels(bearer: string, f: Fetch = fetch): Promise<YtChannelInfo[]> {
  type R = { items?: { id: string; snippet?: { title?: string; description?: string }; statistics?: Record<string, string>; contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] };
  const r = await get<R>(urls().api, "/channels", { part: "snippet,statistics,contentDetails", mine: "true", maxResults: "50" }, bearer, f);
  return (r.items ?? []).map((c) => ({
    id: c.id,
    title: c.snippet?.title ?? c.id,
    description: c.snippet?.description ?? "",
    subscribers: num(c.statistics?.subscriberCount),
    views: num(c.statistics?.viewCount),
    videos: num(c.statistics?.videoCount),
    uploads: c.contentDetails?.relatedPlaylists?.uploads ?? null,
  }));
}

export type YtVideo = { id: string; title: string; publishedAt: string; views: number; likes: number; comments: number };

/** The newest uploads with their numbers. */
export async function recentVideos(bearer: string, uploads: string, n = 6, f: Fetch = fetch): Promise<YtVideo[]> {
  type P = { items?: { contentDetails?: { videoId?: string } }[] };
  const p = await get<P>(urls().api, "/playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: String(n) }, bearer, f);
  const ids = (p.items ?? []).map((i) => i.contentDetails?.videoId).filter((x): x is string => !!x);
  if (!ids.length) return [];
  type V = { items?: { id: string; snippet?: { title?: string; publishedAt?: string }; statistics?: Record<string, string> }[] };
  const v = await get<V>(urls().api, "/videos", { part: "snippet,statistics", id: ids.join(",") }, bearer, f);
  return (v.items ?? []).map((x) => ({
    id: x.id,
    title: x.snippet?.title ?? x.id,
    publishedAt: x.snippet?.publishedAt ?? "",
    views: num(x.statistics?.viewCount),
    likes: num(x.statistics?.likeCount),
    comments: num(x.statistics?.commentCount),
  }));
}

export type YtPeriod = { views: number; minutesWatched: number; subscribersGained: number; subscribersLost: number };

/** Views, watch time and subscribers over the last `days` days (YouTube Analytics). */
export async function periodStats(bearer: string, channelId: string, now: Date, days = 28, f: Fetch = fetch): Promise<YtPeriod> {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  type A = { rows?: number[][] };
  const r = await get<A>(
    urls().analytics,
    "/reports",
    {
      ids: `channel==${channelId}`,
      startDate: day(new Date(now.getTime() - days * 86_400_000)),
      endDate: day(now),
      metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost",
    },
    bearer,
    f,
  );
  const row = r.rows?.[0] ?? [];
  return { views: num(row[0]), minutesWatched: num(row[1]), subscribersGained: num(row[2]), subscribersLost: num(row[3]) };
}

export type YtComment = { id: string; videoId: string; author: string; authorChannelId: string | null; text: string; publishedAt: string; replies: number };

/** The newest top-level comments on the channel's videos. */
export async function recentComments(bearer: string, channelId: string, f: Fetch = fetch): Promise<YtComment[]> {
  type T = {
    items?: {
      snippet?: {
        videoId?: string;
        totalReplyCount?: number;
        topLevelComment?: { id: string; snippet?: { authorDisplayName?: string; authorChannelId?: { value?: string }; textOriginal?: string; publishedAt?: string } };
      };
    }[];
  };
  const r = await get<T>(urls().api, "/commentThreads", { part: "snippet", allThreadsRelatedToChannelId: channelId, order: "time", maxResults: "50", textFormat: "plainText" }, bearer, f);
  return (r.items ?? []).flatMap((t) => {
    const c = t.snippet?.topLevelComment;
    if (!c) return [];
    return [
      {
        id: c.id,
        videoId: t.snippet?.videoId ?? "",
        author: c.snippet?.authorDisplayName ?? "Someone",
        authorChannelId: c.snippet?.authorChannelId?.value ?? null,
        text: c.snippet?.textOriginal ?? "",
        publishedAt: c.snippet?.publishedAt ?? "",
        replies: t.snippet?.totalReplyCount ?? 0,
      },
    ];
  });
}

/** Posts a reply under a comment, as the channel. Returns the new comment id. */
export async function replyToComment(bearer: string, parentId: string, text: string, f: Fetch = fetch): Promise<string> {
  const res = await f(`${urls().api}/comments?part=snippet`, {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    body: JSON.stringify({ snippet: { parentId, textOriginal: text } }),
  });
  if (!res.ok) throw new YouTubeApiError(res.status, await readError(res));
  return ((await res.json()) as { id: string }).id;
}
