import { describe, expect, it } from "vitest";
import { createTestDb } from "@nexi/db/testing";
import { createUsageGate, UsageLimitError } from "./usage-gate";

describe("usage gate", () => {
  it("pause then isPaused returns until", async () => {
    const now = new Date("2026-11-27T10:00:00Z");
    const gate = createUsageGate(await createTestDb(), () => now);
    const until = new Date("2026-11-27T13:00:00Z");
    await gate.pause("coding", until);
    expect(await gate.isPaused("coding")).toEqual(until);
    expect(await gate.isPaused("general")).toBeNull();
  });

  it("isPaused returns null after until passes", async () => {
    let now = new Date("2026-11-27T10:00:00Z");
    const gate = createUsageGate(await createTestDb(), () => now);
    await gate.pause("general", new Date("2026-11-27T11:00:00Z"));
    now = new Date("2026-11-27T11:00:01Z");
    expect(await gate.isPaused("general")).toBeNull();
  });

  it("a later pause replaces an earlier one", async () => {
    const gate = createUsageGate(await createTestDb(), () => new Date("2026-11-27T10:00:00Z"));
    await gate.pause("general", new Date("2026-11-27T11:00:00Z"));
    await gate.pause("general", new Date("2026-11-27T12:00:00Z"));
    expect(await gate.isPaused("general")).toEqual(new Date("2026-11-27T12:00:00Z"));
  });

  it("UsageLimitError carries resetAt", () => {
    const e = new UsageLimitError(new Date("2026-11-27T12:00:00Z"));
    expect(e).toBeInstanceOf(Error);
    expect(e.resetAt.toISOString()).toBe("2026-11-27T12:00:00.000Z");
  });
});
