"use client";
import type { AgentId } from "@nexi/shared";

/** One clip at a time across the whole app: starting a new clip stops the previous one. */
let current: { audio: HTMLAudioElement; url: string; onEnd?: () => void } | null = null;
const listeners = new Set<(playingId: string | null) => void>();
let playingId: string | null = null;

function notify(id: string | null) {
  playingId = id;
  for (const l of listeners) l(id);
}

export function onPlaybackChange(fn: (id: string | null) => void) {
  listeners.add(fn);
  fn(playingId);
  return () => {
    listeners.delete(fn);
  };
}

/** Bumped on every new clip and every stop: a clip whose token is stale never starts playing. */
let token = 0;
let loading: AbortController | null = null;

export function stopPlayback() {
  token++;
  loading?.abort();
  loading = null;
  if (!current) {
    notify(null);
    return;
  }
  current.audio.pause();
  URL.revokeObjectURL(current.url);
  const done = current.onEnd;
  current = null;
  notify(null);
  done?.();
}

export type SpeakError = "no_key" | "no_voices" | "cap" | "bad_key" | "busy" | "voice_failed";

export class SpeakFailed extends Error {
  constructor(readonly code: SpeakError) {
    super(code);
  }
}

/** Fetches the agent's audio for `text` and plays it. Resolves when playback ends or is stopped. */
export async function speakLine(id: string, agent: AgentId, text: string, speech?: string): Promise<void> {
  stopPlayback();
  const mine = token;
  const controller = new AbortController();
  loading = controller;
  notify(`loading:${id}`);
  let blob: Blob;
  try {
    const res = await fetch("/api/voice/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agent, text: text.slice(0, 2500), ...(speech ? { speech: speech.slice(0, 2500) } : {}) }),
      signal: controller.signal,
    });
    if (!res.ok) {
      if (mine === token) notify(null);
      const body = (await res.json().catch(() => ({}))) as { error?: SpeakError };
      throw new SpeakFailed(body.error ?? "voice_failed");
    }
    blob = await res.blob();
  } catch (err) {
    // Stopped or replaced while loading: end quietly, nothing plays.
    if (mine !== token) return;
    throw err;
  }
  if (mine !== token) return; // stopped or replaced while the audio was downloading
  loading = null;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  return new Promise<void>((resolve) => {
    current = { audio, url, onEnd: resolve };
    audio.onended = () => {
      if (current?.audio === audio) {
        URL.revokeObjectURL(url);
        current = null;
        notify(null);
      }
      resolve();
    };
    notify(id);
    audio.play().catch(() => stopPlayback());
  });
}

export const SPEAK_ERROR_TEXT: Record<SpeakError, string> = {
  no_key: "Add your ElevenLabs key to hear the team.",
  no_voices: "No female voices on your ElevenLabs account yet.",
  cap: "This month's voice limit is reached. Raise it in Settings.",
  bad_key: "ElevenLabs did not accept the API key.",
  busy: "ElevenLabs is busy. Try again in a minute.",
  voice_failed: "The voice could not be played.",
};
