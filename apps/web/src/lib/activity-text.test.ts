import { describe, expect, it } from "vitest";
import { describeActivity, groupByDay } from "./activity-text";

const row = (action: string, extra: Partial<{ actor: string; target: string | null; details: Record<string, unknown> | null }> = {}) => ({
  id: 1,
  actor: extra.actor ?? "whatsapp-client",
  action,
  target: extra.target ?? "7",
  details: extra.details ?? null,
  at: "2026-12-05T10:00:00.000Z",
});

describe("describeActivity", () => {
  it("names the client and the agent in plain words", () => {
    const names = { message: { "7": "Meirah M" } };
    expect(describeActivity(row("whatsapp.reply_drafted"), names)).toMatchObject({ text: "Dona drafted a reply for Meirah M", group: "clients", icon: "pen" });
    expect(describeActivity(row("whatsapp.received"), names)).toMatchObject({ text: "Meirah M sent a message", group: "clients" });
    expect(describeActivity(row("whatsapp.sent", { details: { auto: true } }), names)!.text).toBe("A reply to Meirah M went out by itself");
  });

  it("owner actions are 'You', coding uses the task summary", () => {
    const names = { task: { "5": "Add per-client controls" }, approval: { "9": "Julio Rojas" } };
    expect(describeActivity(row("coding.retry", { actor: "owner", target: "5" }), names)).toMatchObject({ text: "You retried “Add per-client controls”", group: "you" });
    expect(describeActivity(row("approval.rejected", { actor: "owner", target: "9" }), names)!.text).toBe("You rejected the card for Julio Rojas");
    expect(describeActivity(row("coding.failed", { actor: "coding", target: "5" }), names)).toMatchObject({ text: "Alice could not finish “Add per-client controls”", tone: "bad", group: "coding" });
    expect(describeActivity(row("agent.switched_off", { actor: "owner", target: "dona", details: { minutes: 60 } }), {})!.text).toBe("You turned Dona off for 1 hour");
  });

  it("hides routine agent runs and falls back for unknown actions", () => {
    expect(describeActivity(row("agent.ok", { actor: "manager" }), {})).toBeNull();
    expect(describeActivity(row("agent.error", { actor: "manager" }), {})).toMatchObject({ tone: "bad", group: "agents" });
    expect(describeActivity(row("something.new", { actor: "manager" }), {})!.text).toBe("Nexi: something new");
  });
});

describe("groupByDay", () => {
  it("groups in the owner's timezone, newest day first", () => {
    const items = [
      { at: "2026-12-05T20:00:00.000Z" }, // 6 Dec 01:00 Karachi
      { at: "2026-12-05T10:00:00.000Z" },
      { at: "2026-12-04T10:00:00.000Z" },
    ];
    const days = groupByDay(items, "Asia/Karachi");
    expect(days.map((d) => [d.day, d.items.length])).toEqual([
      ["2026-12-06", 1],
      ["2026-12-05", 1],
      ["2026-12-04", 1],
    ]);
  });
});
