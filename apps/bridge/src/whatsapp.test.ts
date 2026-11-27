import { describe, expect, it } from "vitest";
import { parseDraftId, parseUnread } from "./whatsapp";

describe("whatsapp tool output parsing", () => {
  it("flattens get_unread groups into WaMessages", () => {
    const text = JSON.stringify([
      {
        chat_id: "923001234567@s.whatsapp.net",
        name: "Ali",
        unread_count: 2,
        messages: [
          { id: "M1", time: "2026-11-27T10:00:00", from: "Ali", text: "salam", type: "text", unread: true },
          { id: "M2", time: "2026-11-27T10:01:00", from: "Ali", text: "", type: "audio", transcript: "website kab tak?" },
        ],
      },
    ]);
    expect(parseUnread(text)).toEqual([
      { id: "M1", chatId: "923001234567@s.whatsapp.net", from: "Ali", text: "salam", at: "2026-11-27T10:00:00" },
      { id: "M2", chatId: "923001234567@s.whatsapp.net", from: "Ali", text: "website kab tak?", at: "2026-11-27T10:01:00" },
    ]);
  });

  it("returns no messages for the 'No unread messages' text", () => {
    expect(parseUnread("No unread messages in allowlisted chats.")).toEqual([]);
  });

  it("reads the draft id from draft_reply output", () => {
    expect(parseDraftId(JSON.stringify({ id: 42, chat: "x", note: "Saved as draft #42. NOT sent." }))).toBe(42);
    expect(parseDraftId("Saved as draft #7. NOT sent.")).toBe(7);
  });

  it("throws when the draft id is missing", () => {
    expect(() => parseDraftId("This contact has never messaged you")).toThrow(/draft id/i);
  });
});
