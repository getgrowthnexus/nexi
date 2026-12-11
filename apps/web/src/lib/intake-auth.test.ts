import { describe, expect, it } from "vitest";
import { intakeAuthorized } from "./intake-auth";

const SECRET = "s".repeat(32);

describe("intakeAuthorized", () => {
  it("accepts the right bearer secret only", () => {
    expect(intakeAuthorized(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(intakeAuthorized(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(intakeAuthorized(SECRET, SECRET)).toBe(false);
    expect(intakeAuthorized(null, SECRET)).toBe(false);
  });

  it("is off when no secret, or a too short one, is configured", () => {
    expect(intakeAuthorized("Bearer ", undefined)).toBe(false);
    expect(intakeAuthorized("Bearer ", "")).toBe(false);
    expect(intakeAuthorized("Bearer short", "short")).toBe(false);
  });
});
