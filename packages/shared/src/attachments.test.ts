import { describe, expect, it } from "vitest";
import { splitAttachments, withAttachments, withoutAttachments } from "./attachments";

describe("chat attachments", () => {
  it("round-trips text and file names", () => {
    const body = withAttachments("dekho ye", [
      { name: "notes.md", content: "# a\nb" },
      { name: "data[1].csv", content: "x,y" },
    ]);
    expect(splitAttachments(body)).toEqual({ text: "dekho ye", files: ["notes.md", "data[1).csv"] });
    expect(withoutAttachments(body)).toBe("dekho ye (attached: notes.md, data[1).csv)");
  });

  it("leaves plain messages alone", () => {
    expect(splitAttachments("hello")).toEqual({ text: "hello", files: [] });
    expect(withoutAttachments("hello")).toBe("hello");
  });

  it("allows a file with no text", () => {
    expect(splitAttachments(withAttachments("", [{ name: "a.txt", content: "hi" }]))).toEqual({ text: "", files: ["a.txt"] });
  });
});
