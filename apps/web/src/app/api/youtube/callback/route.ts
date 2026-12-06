import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, googleApp, myChannels } from "@nexi/shared";
import { getSession } from "@/lib/session";
import { saveYouTubeLogin, YT_STATE_COOKIE, youtubeRedirectUri } from "@/lib/youtube-link";

/** Google sends the owner back here. The state cookie proves this browser started the sign-in. */
export async function GET(req: NextRequest) {
  const base = process.env.BETTER_AUTH_URL ?? req.url;
  const back = (result: string) => {
    const res = NextResponse.redirect(new URL(`/studio?yt=${result}`, base));
    res.cookies.delete({ name: YT_STATE_COOKIE, path: "/api/youtube" });
    return res;
  };
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.redirect(new URL("/login", base));
  const app = googleApp();
  if (!app) return back("setup");
  const q = req.nextUrl.searchParams;
  const state = q.get("state");
  if (!state || state !== req.cookies.get(YT_STATE_COOKIE)?.value) return back("expired");
  if (q.get("error") || !q.get("code")) return back("cancelled");
  try {
    const tokens = await exchangeCode(app, q.get("code")!, youtubeRedirectUri());
    const channels = await myChannels(tokens.accessToken);
    if (!channels.length) return back("nochannel");
    await saveYouTubeLogin(tokens.refreshToken, channels);
    return back("connected");
  } catch (e) {
    console.error("youtube connect failed", e instanceof Error ? e.message : e);
    return back("failed");
  }
}
