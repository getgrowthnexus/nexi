/** Minimal ElevenLabs REST client (docs read 2026-11-27). Server-side only: it needs the API key. */

export const VOICE_MODELS = { standard: "eleven_v4_turbo", premium: "eleven_v4" } as const;

export class VoiceError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "VoiceError";
  }
}
export class VoiceKeyError extends VoiceError {}
export class VoiceBusyError extends VoiceError {}

function baseUrl() {
  return process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io";
}

async function fail(res: Response): Promise<never> {
  const detail = (await res.text().catch(() => "")).slice(0, 200);
  if (res.status === 401 || res.status === 403) throw new VoiceKeyError("ElevenLabs rejected the API key", res.status);
  if (res.status === 429) throw new VoiceBusyError("ElevenLabs is busy or the plan limit was reached", res.status);
  throw new VoiceError(`ElevenLabs error ${res.status}: ${detail}`, res.status);
}

export async function synthesize(
  args: { apiKey: string; voiceId: string; text: string; modelId: string; languageCode: string },
  fetchImpl: typeof fetch = fetch,
): Promise<ArrayBuffer> {
  const res = await fetchImpl(`${baseUrl()}/v1/text-to-speech/${encodeURIComponent(args.voiceId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": args.apiKey, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text: args.text,
      model_id: args.modelId,
      language_code: args.languageCode,
      // Soft, calm delivery: steady, close to the voice, a little style, slightly slower than default.
      voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.15, speed: 0.95, use_speaker_boost: true },
    }),
  });
  if (!res.ok) return fail(res);
  return res.arrayBuffer();
}

export type Voice = { id: string; name: string; accent: string | null; previewUrl: string | null };

export async function listVoices(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<Voice[]> {
  const res = await fetchImpl(`${baseUrl()}/v2/voices?gender=female&page_size=100`, { headers: { "xi-api-key": apiKey } });
  if (!res.ok) return fail(res);
  const data = (await res.json()) as {
    voices?: { voice_id: string; name: string; labels?: Record<string, string>; preview_url?: string | null }[];
  };
  return (data.voices ?? []).map((v) => ({
    id: v.voice_id,
    name: v.name,
    accent: v.labels?.accent ?? null,
    previewUrl: v.preview_url ?? null,
  }));
}

export async function getSubscription(apiKey: string, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(`${baseUrl()}/v1/user/subscription`, { headers: { "xi-api-key": apiKey } });
  if (!res.ok) return fail(res);
  const s = (await res.json()) as { character_count: number; character_limit: number; tier?: string; next_character_count_reset_unix?: number | null };
  return { used: s.character_count, limit: s.character_limit, tier: s.tier ?? null, resetsAt: s.next_character_count_reset_unix ?? null };
}
