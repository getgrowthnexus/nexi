import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { TEAM, type AgentId } from "@nexi/shared";
import { getSession } from "@/lib/session";
import { VoiceBudgetError } from "@/lib/voice/budget";
import { VoiceBusyError, VoiceKeyError } from "@/lib/voice/elevenlabs";
import { NoVoiceKeyError, NoVoicesError, speak } from "@/lib/voice/service";

const Body = z.object({
  agent: z.enum(TEAM.map((a) => a.id) as [AgentId, ...AgentId[]]),
  text: z.string().trim().min(1).max(2500),
  /** Optional spoken form (for example Urdu script) when it differs from the displayed text. */
  speech: z.string().trim().min(1).max(2500).optional(),
});

/** Speaks one line in the agent's voice. The ElevenLabs key never leaves the server. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  try {
    const { audio, cached } = await speak(parsed.data.agent, parsed.data.speech ?? parsed.data.text);
    return new Response(audio, {
      headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=86400", "x-nexi-cache": cached ? "hit" : "miss" },
    });
  } catch (err) {
    if (err instanceof NoVoiceKeyError) return NextResponse.json({ error: "no_key" }, { status: 503 });
    if (err instanceof NoVoicesError) return NextResponse.json({ error: "no_voices" }, { status: 503 });
    if (err instanceof VoiceBudgetError) return NextResponse.json({ error: "cap", used: err.used, cap: err.cap }, { status: 402 });
    if (err instanceof VoiceKeyError) return NextResponse.json({ error: "bad_key" }, { status: 502 });
    if (err instanceof VoiceBusyError) return NextResponse.json({ error: "busy" }, { status: 429 });
    console.error("voice speak failed", err);
    return NextResponse.json({ error: "voice_failed" }, { status: 502 });
  }
}
