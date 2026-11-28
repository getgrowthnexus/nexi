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

  it("carries coding messages both ways", () => {
    const run = {
      type: "code.run",
      taskId: 7,
      project: { kind: "repo", repo: "getgrowthnexus/juc", liveUrl: "https://juc.example", deployTarget: "vps" },
      summary: "Fix the contact button",
      credentials: { github: { token: "ghp_x", login: "getgrowthnexus" } },
    };
    expect(VpsToBridge.parse(run)).toEqual(run);
    expect(VpsToBridge.parse({ type: "code.cancel", taskId: 7 })).toEqual({ type: "code.cancel", taskId: 7 });
    const result = { type: "code.result", taskId: 7, status: "done", summary: "Button fixed", prUrl: "https://github.com/x/y/pull/1", attempts: 1 };
    expect(BridgeToVps.parse(result)).toEqual(result);
    expect(BridgeToVps.parse({ type: "code.progress", taskId: 7, agent: "alice", text: "Reading files" })).toMatchObject({ agent: "alice" });
  });

  it("a progress line longer than 500 characters is refused", () => {
    expect(BridgeToVps.safeParse({ type: "code.progress", taskId: 1, agent: "iqra", text: "x".repeat(501) }).success).toBe(false);
  });
});
