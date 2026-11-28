import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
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

/** M10: the cache keeps at most this much audio (about 3,000 short lines); oldest files go first. */
export const CACHE_MAX_BYTES = 200 * 1024 * 1024;

export async function trimCache(dir = cacheDir(), maxBytes = CACHE_MAX_BYTES): Promise<void> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".mp3"));
  } catch {
    return;
  }
  const files = await Promise.all(
    names.map(async (n) => {
      const s = await stat(join(dir, n)).catch(() => null);
      return { n, size: s?.size ?? 0, at: s?.mtimeMs ?? 0 };
    }),
  );
  let total = files.reduce((t, f) => t + f.size, 0);
  for (const f of files.sort((a, b) => a.at - b.at)) {
    if (total <= maxBytes) break;
    await unlink(join(dir, f.n)).catch(() => {});
    total -= f.size;
  }
}

const inFlight = new Map<string, Promise<ArrayBuffer>>();

/** M3: concurrent misses for the same line share one call, so ElevenLabs is paid once. */
export function onceFor(key: string, make: () => Promise<ArrayBuffer>): Promise<ArrayBuffer> {
  const running = inFlight.get(key);
  if (running) return running;
  const p = make().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

export async function writeCached(key: string, audio: ArrayBuffer, dir = cacheDir()): Promise<void> {
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `${key}.${process.pid}.tmp`);
  await writeFile(tmp, Buffer.from(audio));
  await rename(tmp, join(dir, `${key}.mp3`));
}
