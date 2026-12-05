import { NextResponse } from "next/server";
import { liveStatus } from "@/lib/home-data";
import { getSession } from "@/lib/session";

/** The sidebar team panel polls this: who is working on what, PC online, resting accounts. */
export async function GET() {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await liveStatus(), { headers: { "cache-control": "no-store" } });
}
