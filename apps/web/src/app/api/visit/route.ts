import { NextResponse } from "next/server";
import { recordVisit } from "@/lib/home-data";
import { getSession } from "@/lib/session";

/** Called once when Home opens: asks for a fresh brief since the last visit. */
export async function POST() {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await recordVisit();
  return NextResponse.json({ ok: true });
}
