import { describe, expect, it } from "vitest";
import { decide } from "./policy";

describe("approval policy", () => {
  it.each(["payment", "invoice", "send_file", "delete"] as const)("%s always needs approval", (kind) => {
    expect(decide({ kind })).toBe("approval");
  });

  it("simple client reply is auto-sent", () => {
    expect(decide({ kind: "client_reply", category: "simple" })).toBe("auto");
  });

  it("important client reply needs approval", () => {
    expect(decide({ kind: "client_reply", category: "important" })).toBe("approval");
  });

  it("client reply with no category needs approval", () => {
    expect(decide({ kind: "client_reply" })).toBe("approval");
  });

  it.each(["deploy", "youtube_upload", "handoff"] as const)("%s runs automatically", (kind) => {
    expect(decide({ kind })).toBe("auto");
  });

  it("ignores override flags for always-approval kinds", () => {
    const sneaky = { kind: "delete", category: "simple", override: "auto", force: true } as never;
    expect(decide(sneaky)).toBe("approval");
  });

  it("unknown kinds need approval", () => {
    expect(decide({ kind: "wire_money" } as never)).toBe("approval");
  });
});
