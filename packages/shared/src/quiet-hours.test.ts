import { describe, expect, it } from "vitest";
import { inQuietHours, readQuietHours } from "./quiet-hours";

// 18:00 UTC = 23:00 Karachi, 02:30 UTC = 07:30 Karachi, 03:00 UTC = 08:00 Karachi.
const tz = "Asia/Karachi";
const at = (iso: string) => new Date(iso);

describe("quiet hours", () => {
  it("are off by default and when the setting is junk", () => {
    expect(readQuietHours(undefined)).toEqual({ on: false, from: 23, to: 8 });
    expect(readQuietHours({ on: "yes", from: 99, to: -1 })).toEqual({ on: false, from: 23, to: 8 });
    expect(inQuietHours(readQuietHours(undefined), at("2026-12-04T20:00:00Z"), tz)).toBe(false);
  });

  it("cover the night across midnight in the owner's timezone", () => {
    const q = { on: true, from: 23, to: 8 };
    expect(inQuietHours(q, at("2026-12-04T17:59:00Z"), tz)).toBe(false); // 22:59
    expect(inQuietHours(q, at("2026-12-04T18:00:00Z"), tz)).toBe(true); // 23:00
    expect(inQuietHours(q, at("2026-12-04T02:30:00Z"), tz)).toBe(true); // 07:30
    expect(inQuietHours(q, at("2026-12-04T03:00:00Z"), tz)).toBe(false); // 08:00
  });

  it("also work inside one day, and from == to means never", () => {
    expect(inQuietHours({ on: true, from: 13, to: 15 }, at("2026-12-04T09:00:00Z"), tz)).toBe(true); // 14:00
    expect(inQuietHours({ on: true, from: 13, to: 15 }, at("2026-12-04T11:00:00Z"), tz)).toBe(false); // 16:00
    expect(inQuietHours({ on: true, from: 8, to: 8 }, at("2026-12-04T03:00:00Z"), tz)).toBe(false);
  });
});
