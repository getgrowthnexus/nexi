import "server-only";
import { getDb, settings } from "@nexi/db";
import { TEAM, type AgentId } from "@nexi/shared";
import { inArray } from "drizzle-orm";
import { putSetting } from "../home-data";
import { capFrom, releaseChars, reserveChars, voiceUsage } from "./budget";
import { audioCacheKey, onceFor, readCached, trimCache, writeCached } from "./cache";
import { listVoices, synthesize, VOICE_MODELS, type Voice } from "./elevenlabs";

export type VoiceQuality = keyof typeof VOICE_MODELS;
export type VoicePrefs = { agentVoices: Partial<Record<AgentId, string>>; quality: VoiceQuality; cap: number; autoRead: boolean };

export const apiKey = () => process.env.ELEVENLABS_API_KEY || null;

export async function voicePrefs(): Promise<VoicePrefs> {
  const rows = await getDb()
    .select()
    .from(settings)
    .where(inArray(settings.key, ["agentVoices", "voiceQuality", "voiceMonthlyCharCap", "voiceAutoRead"]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value;
  return {
    agentVoices: (get("agentVoices") as VoicePrefs["agentVoices"]) ?? {},
    quality: get("voiceQuality") === "premium" ? "premium" : "standard",
    cap: capFrom(get("voiceMonthlyCharCap")),
    autoRead: get("voiceAutoRead") === true,
  };
}

let voiceCache: { at: number; voices: Voice[] } | null = null;

/** Female voices on the owner's ElevenLabs account, cached for 10 minutes. */
export async function femaleVoices(key: string): Promise<Voice[]> {
  if (voiceCache && Date.now() - voiceCache.at < 10 * 60 * 1000) return voiceCache.voices;
  const voices = await listVoices(key);
  voiceCache = { at: Date.now(), voices };
  return voices;
}

/** The owner's pick for this agent, else a stable automatic pick so each agent sounds different. */
export function resolveVoiceId(agent: AgentId, prefs: VoicePrefs, voices: Voice[]): string | null {
  const chosen = prefs.agentVoices[agent];
  if (chosen) return chosen;
  if (voices.length === 0) return null;
  const index = TEAM.findIndex((a) => a.id === agent);
  return voices[Math.max(0, index) % voices.length]!.id;
}

/** Audio for one line: cache first, then the monthly cap, then ElevenLabs. */
export async function speak(agent: AgentId, text: string): Promise<{ audio: ArrayBuffer; cached: boolean }> {
  const key = apiKey();
  if (!key) throw new NoVoiceKeyError();
  const prefs = await voicePrefs();
  // M3: a pinned voice needs no voice list, so replaying a cached line makes no ElevenLabs call.
  const voiceId = prefs.agentVoices[agent] ?? resolveVoiceId(agent, prefs, await femaleVoices(key));
  if (!voiceId) throw new NoVoicesError();
  // Pin an automatic pick on first use: otherwise adding a voice to the account reorders the list
  // and agents silently swap voices.
  if (!prefs.agentVoices[agent]) await putSetting("agentVoices", { ...prefs.agentVoices, [agent]: voiceId });
  const modelId = VOICE_MODELS[prefs.quality];
  const cacheKey = audioCacheKey([modelId, voiceId, "ur", text]);
  const hit = await readCached(cacheKey);
  if (hit) return { audio: hit, cached: true };

  const audio = await onceFor(cacheKey, async () => {
    const db = getDb();
    await reserveChars(db, text.length, new Date(), prefs.cap);
    try {
      const fresh = await synthesize({ apiKey: key, voiceId, text, modelId, languageCode: "ur" });
      await writeCached(cacheKey, fresh);
      void trimCache();
      return fresh;
    } catch (err) {
      await releaseChars(db, text.length);
      throw err;
    }
  });
  return { audio, cached: false };
}

export async function voiceStatus() {
  const prefs = await voicePrefs();
  const usage = await voiceUsage(getDb());
  return { hasKey: Boolean(apiKey()), used: usage.chars, cap: prefs.cap, quality: prefs.quality, autoRead: prefs.autoRead };
}

export class NoVoiceKeyError extends Error {}
export class NoVoicesError extends Error {}
