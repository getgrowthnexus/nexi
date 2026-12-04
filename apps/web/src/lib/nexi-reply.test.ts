import { describe, expect, it } from "vitest";
import { parseNexiReply } from "./nexi-reply";

describe("parseNexiReply", () => {
  it("splits Nexi's plain text into paragraphs and titled lists, flagging the decision list", () => {
    const text = [
      "Boss, link mil gaya.",
      "",
      "Aap ka decision chahiye",
      "- Deploy kahan karna hai?",
      "- Repo ka naam theek hai?",
      "",
      "nexi-tests",
      "- Status: done",
    ].join("\n");
    expect(parseNexiReply(text)).toEqual([
      { type: "text", text: "Boss, link mil gaya." },
      { type: "list", title: "Aap ka decision chahiye", items: ["Deploy kahan karna hai?", "Repo ka naam theek hai?"], decision: true },
      { type: "list", title: "nexi-tests", items: ["Status: done"], decision: false },
    ]);
  });

  it("keeps a list without a title, and plain multi-line paragraphs", () => {
    expect(parseNexiReply("- one\n- two\n\nline a\nline b")).toEqual([
      { type: "list", title: null, items: ["one", "two"], decision: false },
      { type: "text", text: "line a\nline b" },
    ]);
  });

  it("joins a wrapped bullet line to its bullet", () => {
    expect(parseNexiReply("Zaroori\n- first part\n  goes on\n- second")).toEqual([
      { type: "list", title: "Zaroori", items: ["first part goes on", "second"], decision: false },
    ]);
  });

  it("strips markdown the owner never wants to see", () => {
    expect(parseNexiReply("**Haan** boss")).toEqual([{ type: "text", text: "Haan boss" }]);
  });
});
