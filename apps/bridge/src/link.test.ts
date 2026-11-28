import { afterEach, describe, expect, it } from "vitest";
import { WebSocketServer } from "ws";
import { backoffDelay, createLink, type Link } from "./link";

describe("backoffDelay", () => {
  it("doubles from 1s and caps at 60s", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 20].map(backoffDelay)).toEqual([
      1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000,
    ]);
  });
});

let wss: WebSocketServer | undefined;
let link: Link | undefined;
afterEach(async () => {
  link?.stop();
  await new Promise<void>((r) => (wss ? wss.close(() => r()) : r()));
  wss = undefined;
});

describe("link", () => {
  it("M7: a message that is not JSON is ignored and later messages still arrive", async () => {
    wss = new WebSocketServer({ port: 0 });
    const port = (wss.address() as { port: number }).port;
    wss.on("connection", (ws) => {
      ws.send("not json {");
      ws.send(JSON.stringify({ type: "wa.send", requestId: "r1", chatId: "c", text: "hi" }));
    });
    const got: unknown[] = [];
    link = createLink({ url: `ws://127.0.0.1:${port}`, token: "tok", onMessage: async (m) => void got.push(m), delay: () => 50 });
    link.start();
    const end = Date.now() + 3000;
    while (got.length < 1 && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
    expect(got).toEqual([{ type: "wa.send", requestId: "r1", chatId: "c", text: "hi" }]);
  });

  it("sends hello with the token on connect and reconnects after the server drops it", async () => {
    wss = new WebSocketServer({ port: 0 });
    const port = (wss.address() as { port: number }).port;
    const hellos: unknown[] = [];
    let first = true;
    wss.on("connection", (ws) => {
      ws.on("message", (d) => {
        const m = JSON.parse(String(d));
        if (m.type === "hello") {
          hellos.push(m);
          if (first) {
            first = false;
            ws.terminate();
          }
        }
      });
    });
    link = createLink({ url: `ws://127.0.0.1:${port}`, token: "tok", onMessage: async () => {}, delay: () => 50 });
    link.start();
    const end = Date.now() + 5000;
    while (hellos.length < 2 && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
    expect(hellos).toEqual([
      { type: "hello", token: "tok" },
      { type: "hello", token: "tok" },
    ]);
  });

  it("I3: when the VPS goes silent (no pings), the link drops the dead connection and reconnects", async () => {
    wss = new WebSocketServer({ port: 0 });
    const port = (wss.address() as { port: number }).port;
    let hellos = 0;
    wss.on("connection", (ws) => ws.on("message", () => hellos++)); // never pings
    link = createLink({ url: `ws://127.0.0.1:${port}`, token: "tok", onMessage: async () => {}, delay: () => 20, idleTimeoutMs: 150 });
    link.start();
    await new Promise((r) => setTimeout(r, 700));
    expect(hellos).toBeGreaterThanOrEqual(2);
  });
});
