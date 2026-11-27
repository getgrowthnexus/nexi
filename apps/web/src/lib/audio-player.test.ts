import { beforeEach, describe, expect, it, vi } from "vitest";

// Minimal browser stand-ins for the player.
const played: string[] = [];
class FakeAudio {
  onended: (() => void) | null = null;
  constructor(public src: string) {}
  play() {
    played.push(this.src);
    return Promise.resolve();
  }
  pause() {}
}

let release: Array<() => void> = [];
beforeEach(() => {
  played.length = 0;
  release = [];
  vi.stubGlobal("Audio", FakeAudio);
  vi.spyOn(URL, "createObjectURL").mockImplementation((b) => `blob:${(b as unknown as { tag: string }).tag}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init: { body: string; signal?: AbortSignal }) => {
      const tag = JSON.parse(init.body).text as string;
      return new Promise((resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        release.push(() => resolve({ ok: true, blob: async () => ({ tag }) }));
      });
    }),
  );
});

describe("audio player (I12)", () => {
  it("a clip stopped while still loading never starts playing", async () => {
    const { speakLine, stopPlayback } = await import("./audio-player");
    const p = speakLine("a", "manager", "line A");
    stopPlayback();
    release.forEach((r) => r());
    await p.catch(() => {});
    await new Promise((r) => setTimeout(r, 10));
    expect(played).toEqual([]);
  });

  it("starting a new clip cancels one that is still loading, so two never overlap", async () => {
    const { speakLine } = await import("./audio-player");
    const a = speakLine("a", "manager", "line A");
    const b = speakLine("b", "manager", "line B");
    release.forEach((r) => r());
    await Promise.race([a.catch(() => {}), new Promise((r) => setTimeout(r, 30))]);
    await new Promise((r) => setTimeout(r, 10));
    expect(played).toEqual(["blob:line B"]);
    void b;
  });
});
