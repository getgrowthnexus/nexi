import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Audio cache on disk: replaying the same line never costs ElevenLabs credits twice.
 * Must live outside the app folder: the dev server watches it, and new files there trigger
 * a rebuild that resets open dialogs. Production sets VOICE_CACHE_DIR to a persistent volume.
 */
export function cacheDir(): string {
  return process.env.VOICE_CACHE_DIR ?? join(tmpdir(), "nexi-voice-cache");
}

export function audioCacheKey(parts: string[]): string {
  return createHash("sha256").update(parts.join("\u0000")).digest("hex");
}

export async function readCached(key: string, dir = cacheDir()): Promise<ArrayBuffer | null> {
  try {
    const buf = await readFile(join(dir, `${key}.mp3`));
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  } catch {
    return null;
  }
}

export async function writeCached(key: string, audio: ArrayBuffer, dir = cacheDir()): Promise<void> {
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `${key}.${process.pid}.tmp`);
  await writeFile(tmp, Buffer.from(audio));
  await rename(tmp, join(dir, `${key}.mp3`));
}
