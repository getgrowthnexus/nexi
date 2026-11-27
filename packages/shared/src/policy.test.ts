import { describe, expect, it } from "vitest";
import { decide, needsOwnerReview } from "./policy";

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

describe("needsOwnerReview (plain-code check, not left to the model)", () => {
  it.each([
    "50% discount de dete hain",
    "Rs 5000 hoga",
    "Price PKR five thousand",
    "$20 extra",
    "Payment kar dein",
    "invoice bhej raha hoon",
    "https://pay.example.com",
    "www.example.com dekhein",
    "5 December tak",
    "kal tak bhej doonga",
    "Monday ko milte hain",
  ])("flags %s", (text) => {
    expect(needsOwnerReview(text)).toBe(true);
  });

  it.each(["Wa alaikum salam! Kaam chal raha hai.", "Shukriya, main check kar ke update deta hoon.", "Ji bilkul, noted."])("lets %s through", (text) => {
    expect(needsOwnerReview(text)).toBe(false);
  });
});
