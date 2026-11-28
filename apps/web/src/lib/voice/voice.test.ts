import { mkdtempSync, readdirSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTestDb } from "@nexi/db/testing";
import { listVoices, synthesize, VoiceBusyError, VoiceKeyError } from "./elevenlabs";
import { audioCacheKey, onceFor, readCached, trimCache, writeCached } from "./cache";
import { capFrom, DEFAULT_MONTHLY_CAP, releaseChars, reserveChars, VoiceBudgetError, voiceUsage } from "./budget";

type Call = { url: string; init: RequestInit };
function fakeFetch(res: { status: number; body?: unknown }, calls: Call[] = []) {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const body = res.body instanceof ArrayBuffer ? res.body : JSON.stringify(res.body ?? {});
    return new Response(body, { status: res.status });
  }) as unknown as typeof fetch;
}

describe("ElevenLabs client", () => {
  it("synthesize posts text, Urdu-capable model and language to the voice endpoint", async () => {
    const calls: Call[] = [];
    const audio = new Uint8Array([1, 2, 3]).buffer;
    const out = await synthesize(
      { apiKey: "k", voiceId: "v1", text: "Salam", modelId: "eleven_v4_turbo", languageCode: "ur" },
      fakeFetch({ status: 200, body: audio }, calls),
    );
    expect(new Uint8Array(out)).toEqual(new Uint8Array([1, 2, 3]));
    expect(calls[0]!.url).toBe("https://api.elevenlabs.io/v1/text-to-speech/v1?output_format=mp3_44100_128");
    expect((calls[0]!.init.headers as Record<string, string>)["xi-api-key"]).toBe("k");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ text: "Salam", model_id: "eleven_v4_turbo", language_code: "ur" });
    expect(body.voice_settings).toMatchObject({ stability: 0.5, similarity_boost: 0.75 });
  });

  it("maps 401 to VoiceKeyError and 429 to VoiceBusyError", async () => {
    const args = { apiKey: "bad", voiceId: "v", text: "x", modelId: "eleven_v4_turbo", languageCode: "ur" };
    await expect(synthesize(args, fakeFetch({ status: 401 }))).rejects.toBeInstanceOf(VoiceKeyError);
    await expect(synthesize(args, fakeFetch({ status: 429 }))).rejects.toBeInstanceOf(VoiceBusyError);
  });

  it("lists female voices with name, accent and preview", async () => {
    const calls: Call[] = [];
    const voices = await listVoices(
      "k",
      fakeFetch(
        {
          status: 200,
          body: { voices: [{ voice_id: "a", name: "Sana", labels: { accent: "pakistani", gender: "female" }, preview_url: "https://p/a.mp3" }] },
        },
        calls,
      ),
    );
    expect(calls[0]!.url).toBe("https://api.elevenlabs.io/v2/voices?gender=female&page_size=100");
    expect(voices).toEqual([{ id: "a", name: "Sana", accent: "pakistani", previewUrl: "https://p/a.mp3" }]);
  });
});

describe("audio cache", () => {
  it("M3: two requests for the same missing line share one ElevenLabs call", async () => {
    let calls = 0;
    const make = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 20));
      return new Uint8Array([1]).buffer;
    };
    const [a, b] = await Promise.all([onceFor("k1", make), onceFor("k1", make)]);
    expect(calls).toBe(1);
    expect(a).toBe(b);
    await onceFor("k1", make);
    expect(calls).toBe(2);
    await expect(onceFor("k2", async () => { throw new Error("x"); })).rejects.toThrow("x");
    expect(await onceFor("k2", make)).toBeInstanceOf(ArrayBuffer);
  });

  it("M10: the cache drops its oldest files when it grows past the limit", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nexi-voice-"));
    for (const [i, k] of ["old", "mid", "new"].entries()) {
      await writeCached(k, new Uint8Array(100).buffer, dir);
      const t = new Date(Date.UTC(2026, 10, 1 + i));
      utimesSync(join(dir, `${k}.mp3`), t, t);
    }
    await trimCache(dir, 250);
    expect(readdirSync(dir).sort()).toEqual(["mid.mp3", "new.mp3"]);
    await trimCache(dir, 1_000);
    expect(readdirSync(dir)).toHaveLength(2);
  });

  it("same inputs give the same key, different text a different key", () => {
    const a = audioCacheKey(["eleven_v4_turbo", "v1", "ur", "Salam"]);
    expect(audioCacheKey(["eleven_v4_turbo", "v1", "ur", "Salam"])).toBe(a);
    expect(audioCacheKey(["eleven_v4_turbo", "v1", "ur", "Salam!"])).not.toBe(a);
  });

  it("round-trips audio and misses unknown keys", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nexi-voice-"));
    const key = audioCacheKey(["x"]);
    expect(await readCached(key, dir)).toBeNull();
    await writeCached(key, new Uint8Array([9, 8]).buffer, dir);
    expect(new Uint8Array((await readCached(key, dir))!)).toEqual(new Uint8Array([9, 8]));
  });
});

describe("monthly character cap", () => {
  const nov = new Date("2026-11-27T10:00:00Z");

  it("M2: a cap of 0 means no voice at all, not the default", async () => {
    expect(capFrom(0)).toBe(0);
    expect(capFrom("0")).toBe(0);
    expect(capFrom(12_000)).toBe(12_000);
    expect(capFrom("12000")).toBe(12_000);
    for (const v of [undefined, null, "", "abc", -5, 1.5, {}]) expect(capFrom(v), String(v)).toBe(DEFAULT_MONTHLY_CAP);
    const db = await createTestDb();
    await expect(reserveChars(db, 1, nov, capFrom(0))).rejects.toBeInstanceOf(VoiceBudgetError);
  });

  it("M3: releasing gives characters back and never goes below zero", async () => {
    const db = await createTestDb();
    await reserveChars(db, 300, nov, 1_000);
    await releaseChars(db, 100, nov);
    expect((await voiceUsage(db, nov)).chars).toBe(200);
    await releaseChars(db, 500, nov);
    expect((await voiceUsage(db, nov)).chars).toBe(0);
  });

  it("adds characters up to the cap and refuses beyond it without counting", async () => {
    const db = await createTestDb();
    await reserveChars(db, 40_000, nov, 50_000);
    await expect(reserveChars(db, 10_001, nov, 50_000)).rejects.toBeInstanceOf(VoiceBudgetError);
    expect((await voiceUsage(db, nov)).chars).toBe(40_000);
    await reserveChars(db, 10_000, nov, 50_000);
    expect((await voiceUsage(db, nov)).chars).toBe(50_000);
  });

  it("starts from zero in a new month", async () => {
    const db = await createTestDb();
    await reserveChars(db, 49_000, nov, 50_000);
    const dec = new Date("2026-12-01T00:30:00Z");
    expect((await voiceUsage(db, dec)).chars).toBe(0);
    await reserveChars(db, 49_000, dec, 50_000);
    expect((await voiceUsage(db, dec)).chars).toBe(49_000);
  });
});
