import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { BridgeOfflineError, createBridgeServer, type BridgeServer } from "./bridge-server";

const TOKEN = "test-bridge-token-0123456789";
let server: BridgeServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

function connect(port: number) {
  return new Promise<WebSocket>((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/bridge`);
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}
const nextMessage = (ws: WebSocket) =>
  new Promise<Record<string, unknown>>((r) => ws.once("message", (d) => r(JSON.parse(String(d)))));
const closed = (ws: WebSocket) => new Promise<number>((r) => ws.once("close", (code) => r(code)));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("bridge server", () => {
  it("rejects hello with wrong token", async () => {
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {} });
    const ws = await connect(server.port);
    const done = closed(ws);
    ws.send(JSON.stringify({ type: "hello", token: "wrong" }));
    expect(await done).toBe(4401);
    expect(server.isOnline()).toBe(false);
  });

  it("goes online after a correct hello and delivers incoming messages", async () => {
    const got: unknown[] = [];
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async (m) => void got.push(...m) });
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ type: "hello", token: TOKEN }));
    await sleep(100);
    expect(server.isOnline()).toBe(true);
    ws.send(JSON.stringify({ type: "wa.incoming", messages: [{ id: "1", chatId: "c", from: "A", text: "hi", at: "t" }] }));
    await sleep(100);
    expect(got).toHaveLength(1);
    ws.close();
  });

  it("request resolves with the bridge's result", async () => {
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {} });
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ type: "hello", token: TOKEN }));
    await sleep(100);
    ws.on("message", (d) => {
      const m = JSON.parse(String(d));
      if (m.type === "wa.send") ws.send(JSON.stringify({ type: "result", requestId: m.requestId, ok: true, data: { sent: true } }));
    });
    const res = await server.request({ type: "wa.send", chatId: "c", text: "hello" });
    expect(res).toMatchObject({ ok: true, data: { sent: true } });
    ws.close();
  });

  it("M6: a request the bridge would refuse (empty text) fails at once instead of waiting for the timeout", async () => {
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {}, requestTimeoutMs: 5_000 });
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ type: "hello", token: TOKEN }));
    await sleep(100);
    const sent: unknown[] = [];
    ws.on("message", (d) => sent.push(JSON.parse(String(d))));
    const started = Date.now();
    const res = await server.request({ type: "wa.send", chatId: "c", text: "" });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/invalid/i);
    await sleep(50);
    expect(sent.filter((m) => (m as { type: string }).type === "wa.send")).toHaveLength(0);
    ws.close();
  });

  it("code messages from an authed bridge reach onCode; before hello they are ignored; send reaches the bridge", async () => {
    const got: unknown[] = [];
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {}, onCode: async (m) => void got.push(m) });
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ type: "code.progress", taskId: 1, agent: "alice", text: "early" }));
    await sleep(50);
    expect(got).toHaveLength(0);
    const ws2 = await connect(server.port);
    ws2.send(JSON.stringify({ type: "hello", token: TOKEN }));
    await sleep(100);
    const incoming = nextMessage(ws2);
    expect(server.send({ type: "code.cancel", taskId: 4 })).toBe(true);
    expect(await incoming).toEqual({ type: "code.cancel", taskId: 4 });
    ws2.send(JSON.stringify({ type: "code.progress", taskId: 1, agent: "alice", text: "Reading files" }));
    ws2.send(JSON.stringify({ type: "code.result", taskId: 1, status: "done", summary: "ok", attempts: 1 }));
    await sleep(100);
    expect(got).toEqual([
      { type: "code.progress", taskId: 1, agent: "alice", text: "Reading files" },
      { type: "code.result", taskId: 1, status: "done", summary: "ok", attempts: 1 },
    ]);
    ws2.close();
  });

  it("request rejects BridgeOfflineError when no bridge is connected", async () => {
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {} });
    await expect(server.request({ type: "wa.send", chatId: "c", text: "x" })).rejects.toBeInstanceOf(BridgeOfflineError);
  });

  it("ignores messages before hello", async () => {
    const got: unknown[] = [];
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async (m) => void got.push(...m) });
    const ws = await connect(server.port);
    const done = closed(ws);
    ws.send(JSON.stringify({ type: "wa.incoming", messages: [{ id: "1", chatId: "c", from: "A", text: "hi", at: "t" }] }));
    expect(await done).toBe(4401);
    expect(got).toHaveLength(0);
  });

  it("goes offline when the bridge disconnects", async () => {
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {} });
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ type: "hello", token: TOKEN }));
    await sleep(100);
    ws.close();
    await sleep(100);
    expect(server.isOnline()).toBe(false);
  });

  it("I3: a bridge that stops answering pings is dropped, so the dashboard shows it offline", async () => {
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {}, heartbeatMs: 100 });
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/bridge`, { autoPong: false });
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ type: "hello", token: TOKEN }));
    await sleep(50);
    expect(server.isOnline()).toBe(true);
    await sleep(400);
    expect(server.isOnline()).toBe(false);
  });

  it("I3: a bridge that answers pings stays online", async () => {
    server = await createBridgeServer({ token: TOKEN, port: 0, onIncoming: async () => {}, heartbeatMs: 100 });
    const ws = await connect(server.port);
    ws.send(JSON.stringify({ type: "hello", token: TOKEN }));
    await sleep(450);
    expect(server.isOnline()).toBe(true);
    ws.close();
  });
});
