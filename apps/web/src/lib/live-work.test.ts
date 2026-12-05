import { describe, expect, it } from "vitest";
import { workingFrom } from "./live-work";

const now = new Date("2026-12-05T10:00:00Z");
const ago = (s: number) => new Date(now.getTime() - s * 1000);

describe("workingFrom", () => {
  it("turns running agent runs into plain words and skips dead rows", () => {
    const w = workingFrom(
      [
        { agent: "whatsapp-client", startedAt: ago(5) },
        { agent: "reply-writer", startedAt: ago(20 * 60) }, // died 20 min ago
        { agent: "manager", startedAt: ago(2) },
      ],
      null,
      now,
    );
    expect(w).toEqual({ zen: "Reading a new message", nexi: "Thinking" });
  });

  it("shows Alice's latest step, or Iqra checking", () => {
    expect(workingFrom([], { summary: "Add a README line", lastEvent: { agent: "alice", text: "Editing   README.md" } }, now).alice).toBe("Editing README.md");
    expect(workingFrom([], { summary: "Add a README line", lastEvent: { agent: "iqra", text: "x" } }, now).alice).toBe("Iqra is checking “Add a README line”");
    expect(workingFrom([], { summary: "Add a README line", lastEvent: null }, now).alice).toBe("On “Add a README line”");
  });
});
