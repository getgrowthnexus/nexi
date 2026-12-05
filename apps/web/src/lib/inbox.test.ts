import { describe, expect, it } from "vitest";
import { buildInbox, countByTab, filterTab, keepPosition, tabOf } from "./inbox";

const approval = (id: number, kind: string, createdAt = "2026-12-01T10:00:00.000Z", status: "pending" | "failed" = "pending") => ({
  id,
  kind,
  clientName: "Ali",
  reason: "r",
  preview: "p",
  createdAt,
  status,
});
const needs = (id: number) => ({ id, body: "b", receivedAt: "2026-12-01T09:00:00.000Z", clientName: "Sara" });
const coding = (id: number, status = "failed") => ({ id, project: "juc", summary: "s", size: "small" as const, status, prUrl: null, liveUrl: null, backupPath: null });

describe("inbox tabs", () => {
  it("puts each kind in its tab", () => {
    expect(tabOf({ type: "approval", approval: approval(1, "client_reply") })).toBe("replies");
    expect(tabOf({ type: "needs", message: needs(1) })).toBe("replies");
    expect(tabOf({ type: "approval", approval: approval(1, "coding_start") })).toBe("coding");
    expect(tabOf({ type: "coding", task: coding(1) as never })).toBe("coding");
    expect(tabOf({ type: "approval", approval: approval(1, "payment") })).toBe("money");
    expect(tabOf({ type: "approval", approval: approval(1, "invoice") })).toBe("money");
    expect(tabOf({ type: "approval", approval: approval(1, "send_file") })).toBe("other");
    expect(tabOf({ type: "approval", approval: approval(1, "delete") })).toBe("other");
  });
});

describe("buildInbox", () => {
  it("orders urgent first: failed sends, messages Nexi gave up on, coding, then approvals oldest first", () => {
    const items = buildInbox(
      [approval(1, "client_reply", "2026-12-02T00:00:00.000Z"), approval(2, "client_reply", "2026-12-01T00:00:00.000Z"), approval(3, "payment", "2026-12-03T00:00:00.000Z", "failed")],
      [needs(7)],
      [coding(9) as never],
    );
    expect(items.map((i) => i.key)).toEqual(["approval-3", "needs-7", "coding-9", "approval-2", "approval-1"]);
  });

  it("counts per tab, with all", () => {
    const items = buildInbox([approval(1, "client_reply"), approval(2, "invoice")], [needs(3)], [coding(4) as never]);
    expect(countByTab(items)).toEqual({ all: 4, replies: 2, coding: 1, money: 1, other: 0, snoozed: 0 });
    expect(filterTab(items, "money").map((i) => i.key)).toEqual(["approval-2"]);
    expect(filterTab(items, "all")).toHaveLength(4);
  });
});

describe("keepPosition", () => {
  const keys = (...k: string[]) => k;
  it("stays on the same item when the list changes around it", () => {
    expect(keepPosition(keys("a", "b", "c"), keys("x", "a", "b", "c"), 1)).toBe(2);
  });
  it("after the shown item is decided, shows the one that took its place", () => {
    expect(keepPosition(keys("a", "b", "c"), keys("a", "c"), 1)).toBe(1);
  });
  it("after the last item is decided, steps back", () => {
    expect(keepPosition(keys("a", "b", "c"), keys("a", "b"), 2)).toBe(1);
  });
  it("an empty list gives 0", () => {
    expect(keepPosition(keys("a"), [], 0)).toBe(0);
  });
});

describe("snoozed approvals", () => {
  const now = new Date("2026-12-05T10:00:00.000Z");
  it("leave All and wait in the Snoozed tab until their time passes", () => {
    const later = { ...approval(1, "client_reply"), snoozedUntil: "2026-12-05T11:00:00.000Z" };
    const past = { ...approval(2, "client_reply"), snoozedUntil: "2026-12-05T09:00:00.000Z" };
    const items = buildInbox([later, past, approval(3, "invoice")], [], [], now);
    expect(filterTab(items, "all").map((i) => i.key)).toEqual(["approval-2", "approval-3"]);
    expect(filterTab(items, "snoozed").map((i) => i.key)).toEqual(["approval-1"]);
    expect(countByTab(items)).toMatchObject({ all: 2, replies: 1, money: 1, snoozed: 1 });
  });
});

