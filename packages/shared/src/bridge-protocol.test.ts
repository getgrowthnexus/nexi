import { describe, expect, it } from "vitest";
import { BridgeToVps, VpsToBridge } from "./bridge-protocol";

describe("bridge protocol", () => {
  it("parses a hello and an incoming batch", () => {
    expect(BridgeToVps.parse({ type: "hello", token: "t" })).toEqual({ type: "hello", token: "t" });
    const msg = { id: "A1", chatId: "923001234567@s.whatsapp.net", from: "Ali", text: "salam", at: "2026-11-27T10:00:00" };
    expect(BridgeToVps.parse({ type: "wa.incoming", messages: [msg] })).toMatchObject({ messages: [msg] });
  });

  it("rejects unknown message types", () => {
    expect(BridgeToVps.safeParse({ type: "wa.delete_everything" }).success).toBe(false);
    expect(VpsToBridge.safeParse({ type: "shell", cmd: "rm -rf /" }).success).toBe(false);
  });

  it("requires a requestId on wa.send", () => {
    expect(VpsToBridge.safeParse({ type: "wa.send", chatId: "x", text: "hi" }).success).toBe(false);
    expect(VpsToBridge.safeParse({ type: "wa.send", requestId: "r1", chatId: "x", text: "hi" }).success).toBe(true);
  });
});
