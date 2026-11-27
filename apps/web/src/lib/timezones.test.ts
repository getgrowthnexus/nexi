import { describe, expect, it } from "vitest";
import { isValidTimeZone, timezoneOptions } from "./timezones";

describe("timezones", () => {
  const at = new Date("2026-11-27T10:00:00Z");

  it("lists every runtime timezone plus UTC, not a short hardcoded list", () => {
    const opts = timezoneOptions(at);
    expect(opts.length).toBeGreaterThan(300);
    expect(opts.map((o) => o.value)).toContain("UTC");
    expect(new Set(opts.map((o) => o.value)).size).toBe(opts.length);
  });

  it("labels by city with region and current offset", () => {
    const karachi = timezoneOptions(at).find((o) => o.value === "Asia/Karachi");
    expect(karachi).toEqual({ value: "Asia/Karachi", label: "Karachi", hint: "Asia, GMT+5" });
    const ny = timezoneOptions(at).find((o) => o.value === "America/New_York");
    expect(ny?.label).toBe("New York");
  });

  it("sorts by offset, west to east", () => {
    const values = timezoneOptions(at).map((o) => o.value);
    expect(values.indexOf("America/New_York")).toBeLessThan(values.indexOf("Europe/London"));
    expect(values.indexOf("Europe/London")).toBeLessThan(values.indexOf("Asia/Karachi"));
  });

  it("rejects timezones that do not exist", () => {
    expect(isValidTimeZone("Asia/Karachi")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
  });
});
