import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSentLog } from "./sent-log";

describe("sent log (send each key once)", () => {
  it("runs the send once per key and returns the first result for repeats", async () => {
    const log = createSentLog(join(mkdtempSync(join(tmpdir(), "nexi-sent-")), "sent.json"));
    let sends = 0;
    const send = async () => ({ draftId: ++sends });
    expect(await log.once("msg:1", send)).toEqual({ draftId: 1 });
    expect(await log.once("msg:1", send)).toEqual({ draftId: 1 });
    expect(sends).toBe(1);
    expect(await log.once("msg:2", send)).toEqual({ draftId: 2 });
  });

  it("remembers keys across restarts of the bridge", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "nexi-sent-")), "sent.json");
    await createSentLog(file).once("approval:7", async () => ({ ok: 1 }));
    let sends = 0;
    const again = await createSentLog(file).once("approval:7", async () => ({ ok: ++sends }));
    expect(again).toEqual({ ok: 1 });
    expect(sends).toBe(0);
  });

  it("a failed send is not remembered, so it can be tried again", async () => {
    const log = createSentLog(join(mkdtempSync(join(tmpdir(), "nexi-sent-")), "sent.json"));
    await expect(log.once("msg:3", async () => { throw new Error("refused"); })).rejects.toThrow("refused");
    expect(await log.once("msg:3", async () => ({ ok: true }))).toEqual({ ok: true });
  });

  it("two overlapping requests for the same key send only once", async () => {
    const log = createSentLog(join(mkdtempSync(join(tmpdir(), "nexi-sent-")), "sent.json"));
    let sends = 0;
    const slow = async () => { sends++; await new Promise((r) => setTimeout(r, 30)); return { n: sends }; };
    const [a, b] = await Promise.all([log.once("msg:4", slow), log.once("msg:4", slow)]);
    expect(sends).toBe(1);
    expect(a).toEqual(b);
  });
});
