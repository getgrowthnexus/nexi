import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

const MAX_ENTRIES = 5000;

/**
 * Remembers which send keys were already delivered (in a file, so it survives restarts).
 * A repeated key returns the first result instead of messaging the client again.
 */
export function createSentLog(file: string) {
  let entries: Record<string, { at: string; result: unknown }> = {};
  try {
    if (existsSync(file)) entries = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    entries = {};
  }
  const inFlight = new Map<string, Promise<unknown>>();

  function save() {
    const keys = Object.keys(entries);
    if (keys.length > MAX_ENTRIES) for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete entries[k];
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(entries));
    renameSync(tmp, file);
  }

  return {
    async once<T>(key: string, send: () => Promise<T>): Promise<T> {
      if (key in entries) return entries[key]!.result as T;
      const running = inFlight.get(key);
      if (running) return running as Promise<T>;
      const p = (async () => {
        const result = await send();
        entries[key] = { at: new Date().toISOString(), result };
        save();
        return result;
      })();
      inFlight.set(key, p);
      try {
        return await p;
      } finally {
        inFlight.delete(key);
      }
    },
  };
}
