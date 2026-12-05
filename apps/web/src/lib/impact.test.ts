import { describe, expect, it } from "vitest";
import { impactFrom, savedText } from "./impact";

describe("impactFrom", () => {
  it("counts known actions in a fixed order and adds up the minutes", () => {
    const i = impactFrom({ "coding.done": 1, "whatsapp.analyzed": 10, "whatsapp.reply_drafted": 5, "agent.ok": 99 });
    expect(i.items.map((x) => [x.key, x.n])).toEqual([
      ["read", 10],
      ["drafted", 5],
      ["coded", 1],
    ]);
    expect(i.total).toBe(16);
    expect(i.items.map((x) => x.label)).toEqual(["messages read", "replies drafted", "coding task done"]);
    expect(i.minutesSaved).toBe(10 * 2 + 5 * 4 + 45);
  });

  it("is empty when nothing happened", () => {
    expect(impactFrom({})).toEqual({ items: [], total: 0, minutesSaved: 0 });
  });
});

describe("savedText", () => {
  it("minutes under an hour, half hours above", () => {
    expect(savedText(0)).toBe("0 min");
    expect(savedText(40)).toBe("40 min");
    expect(savedText(95)).toBe("1.5 h");
    expect(savedText(125)).toBe("2 h");
  });
});
