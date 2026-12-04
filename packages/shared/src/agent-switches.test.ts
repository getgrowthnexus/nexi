import { describe, expect, it } from "vitest";
import { applySwitch, isOff, offUntil, readSwitches } from "./agent-switches";

const now = new Date("2026-12-05T10:00:00Z");
const later = (h: number) => new Date(now.getTime() + h * 3600_000).toISOString();

describe("agent switches", () => {
  it("everything is on by default, and stored junk reads as on", () => {
    expect(isOff(readSwitches(undefined), "zen", now)).toBe(false);
    expect(readSwitches({ zen: "x", dona: { until: 5 }, nope: { until: null } })).toEqual({});
  });

  it("an agent turned off stays off until its time passes, then is on again by itself", () => {
    const s = applySwitch({}, "dona", { off: true, minutes: 60 }, now);
    expect(s.dona).toEqual({ until: later(1) });
    expect(isOff(s, "dona", now)).toBe(true);
    expect(isOff(s, "zen", now)).toBe(false);
    expect(isOff(s, "dona", new Date(now.getTime() + 61 * 60_000))).toBe(false);
  });

  it("off with no time stays off until turned on", () => {
    const s = applySwitch({}, "alice", { off: true, minutes: null }, now);
    expect(isOff(s, "alice", new Date("2030-01-01T00:00:00Z"))).toBe(true);
    expect(offUntil(s, "alice", now)).toBe("forever");
    expect(isOff(applySwitch(s, "alice", { off: false }, now), "alice", now)).toBe(false);
  });

  it("pause all turns every agent off, and the later end wins", () => {
    let s = applySwitch({}, "zen", { off: true, minutes: 48 * 60 }, now);
    s = applySwitch(s, "all", { off: true, minutes: 24 * 60 }, now);
    for (const id of ["zen", "dona", "alice", "brief"] as const) expect(isOff(s, id, now)).toBe(true);
    expect(offUntil(s, "dona", now)).toBe(later(24));
    expect(offUntil(s, "zen", now)).toBe(later(48));
  });

  it("resume all clears every switch", () => {
    let s = applySwitch({}, "zen", { off: true, minutes: null }, now);
    s = applySwitch(s, "all", { off: true, minutes: 60 }, now);
    expect(applySwitch(s, "all", { off: false }, now)).toEqual({});
  });

  it("turning one agent on while pause all runs is not possible: all wins", () => {
    let s = applySwitch({}, "all", { off: true, minutes: 60 }, now);
    s = applySwitch(s, "zen", { off: false }, now);
    expect(isOff(s, "zen", now)).toBe(true);
  });

  it("refuses bad durations", () => {
    expect(() => applySwitch({}, "zen", { off: true, minutes: 0 }, now)).toThrow();
    expect(() => applySwitch({}, "zen", { off: true, minutes: 31 * 24 * 60 }, now)).toThrow();
  });
});
