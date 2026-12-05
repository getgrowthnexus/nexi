import { describe, expect, it } from "vitest";
import { ago, clientPulse } from "./client-pulse";

const now = new Date("2026-12-05T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000);

describe("clientPulse", () => {
  it("needs your reply beats cards, cards beat calm", () => {
    expect(clientPulse({ needsYou: 1, cards: 2, lastInAt: hoursAgo(3), lastText: "Price?" }, now)).toMatchObject({ tone: "bad", label: "Needs your reply", detail: "Last message 3 h ago: “Price?”", rank: 0 });
    expect(clientPulse({ needsYou: 0, cards: 2, lastInAt: hoursAgo(1), lastText: null }, now)).toMatchObject({ tone: "warn", label: "2 cards waiting", rank: 1 });
    expect(clientPulse({ needsYou: 0, cards: 0, lastInAt: hoursAgo(30), lastText: "ok" }, now)).toMatchObject({ tone: "calm", label: "All good", rank: 2 });
  });

  it("a client silent for two weeks is quiet, one who never wrote has no messages", () => {
    expect(clientPulse({ needsYou: 0, cards: 0, lastInAt: hoursAgo(24 * 20), lastText: "bye" }, now)).toMatchObject({ tone: "quiet", label: "Quiet for 20 days" });
    expect(clientPulse({ needsYou: 0, cards: 0, lastInAt: null, lastText: null }, now)).toMatchObject({ label: "No messages yet", detail: null });
  });
});

describe("ago", () => {
  it("reads like a person would say it", () => {
    expect(ago(now, now)).toBe("just now");
    expect(ago(hoursAgo(0.5), now)).toBe("30 min ago");
    expect(ago(hoursAgo(5), now)).toBe("5 h ago");
    expect(ago(hoursAgo(24), now)).toBe("1 day ago");
  });
});
