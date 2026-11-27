import { describe, expect, it } from "vitest";
import { shouldRefreshBrief } from "./brief-refresh";

const now = new Date("2026-11-27T09:05:00Z");

describe("shouldRefreshBrief (I7: opening Home must not burn Claude runs)", () => {
  it("makes a brief when there is none yet", () => {
    expect(shouldRefreshBrief({ latestAt: null, newActivity: 0, now })).toBe(true);
  });
  it("keeps the brief when nothing happened since and it is recent", () => {
    expect(shouldRefreshBrief({ latestAt: new Date("2026-11-27T09:00:00Z"), newActivity: 0, now })).toBe(false);
  });
  it("refreshes when something happened since the last brief", () => {
    expect(shouldRefreshBrief({ latestAt: new Date("2026-11-27T09:00:00Z"), newActivity: 2, now })).toBe(true);
  });
  it("refreshes an old brief after two hours even when quiet", () => {
    expect(shouldRefreshBrief({ latestAt: new Date("2026-11-27T06:59:00Z"), newActivity: 0, now })).toBe(true);
  });
});
