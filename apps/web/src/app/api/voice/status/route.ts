import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { apiKey, femaleVoices, voiceStatus } from "@/lib/voice/service";

/** Voice setup for the UI: whether a key exists, this month's use, the cap, and the available voices. */
export async function GET() {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const status = await voiceStatus();
  const key = apiKey();
  let voices: Awaited<ReturnType<typeof femaleVoices>> = [];
  let voicesError: string | null = null;
  if (key) {
    try {
      voices = await femaleVoices(key);
    } catch (e) {
      voicesError = e instanceof Error ? e.message : "Could not load voices";
    }
  }
  return NextResponse.json({ ...status, voices, voicesError });
}
