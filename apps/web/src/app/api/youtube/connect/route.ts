import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { googleApp, googleAuthUrl } from "@nexi/shared";
import { getSession } from "@/lib/session";
import { YT_STATE_COOKIE, youtubeRedirectUri } from "@/lib/youtube-link";

/** "Connect YouTube": sends the owner to Google's own sign-in page. */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.redirect(new URL("/login", req.url));
  const app = googleApp();
  if (!app) return NextResponse.redirect(new URL("/studio?yt=setup", process.env.BETTER_AUTH_URL ?? req.url));
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(googleAuthUrl(app, youtubeRedirectUri(), state));
  res.cookies.set(YT_STATE_COOKIE, state, { httpOnly: true, sameSite: "lax", secure: youtubeRedirectUri().startsWith("https:"), path: "/api/youtube", maxAge: 600 });
  return res;
}
