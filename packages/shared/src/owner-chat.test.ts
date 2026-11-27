import { describe, expect, it } from "vitest";
import { normalizeOwnerChat } from "./owner-chat";

describe("normalizeOwnerChat (what the WhatsApp connector can match)", () => {
  it.each([
    ["https://wa.me/923271129295", "923271129295"],
    ["wa.me/923271129295?text=hi", "923271129295"],
    ["+92 327 1129295", "923271129295"],
    ["0092-327-1129295", "923271129295"],
    ["923271129295@s.whatsapp.net", "923271129295@s.whatsapp.net"],
    ["  ", ""],
  ])("%s → %s", (input, out) => {
    expect(normalizeOwnerChat(input)).toBe(out);
  });

  it("accepts a number (how jsonb returns a digits-only value) and ignores other types", () => {
    expect(normalizeOwnerChat(923271129295)).toBe("923271129295");
    expect(normalizeOwnerChat(null)).toBe("");
    expect(normalizeOwnerChat({ a: 1 })).toBe("");
  });

  it("keeps a contact name as typed (the connector matches names too)", () => {
    expect(normalizeOwnerChat(" Touseef Personal ")).toBe("Touseef Personal");
  });
});
