import { describe, expect, it } from "vitest";
import { approvals, auditLog, chatMessages, clients, messages, settings } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import { eq } from "drizzle-orm";
import { answerOwnerMessages, buildBriefInput, runBrief } from "./brief";
import { codeProjects, codingTasks } from "@nexi/db";

const TZ = "Asia/Karachi";

async function seed() {
  const db = await createTestDb();
  const [c] = await db.insert(clients).values({ name: "Ali Khan", whatsappJid: "92300@s.whatsapp.net" }).returning();
  await db.insert(messages).values([
    { clientId: c!.id, waMessageId: "old", direction: "in", body: "old message", receivedAt: new Date("2026-11-26T10:00:00Z") },
    { clientId: c!.id, waMessageId: "new", direction: "in", body: "logo kab tak?", receivedAt: new Date("2026-11-27T20:30:00Z") },
  ]);
  await db.insert(auditLog).values([
    { actor: "whatsapp-client", action: "whatsapp.sent", target: "1", at: new Date("2026-11-26T11:00:00Z") },
    { actor: "whatsapp-client", action: "whatsapp.sent", target: "2", at: new Date("2026-11-27T20:31:00Z") },
  ]);
  await db.insert(approvals).values({ kind: "client_reply", payload: { clientId: c!.id }, preview: "x", reason: "price" });
  return db;
}

describe("brief input", () => {
  it("excludes events before since", async () => {
    const db = await seed();
    const input = await buildBriefInput(db, new Date("2026-11-27T00:00:00Z"), TZ);
    expect(input.text).toContain("logo kab tak?");
    expect(input.text).not.toContain("old message");
    expect(input.events).toBe(2);
  });

  it("renders times in the owner's timezone", async () => {
    const db = await seed();
    const input = await buildBriefInput(db, new Date("2026-11-27T00:00:00Z"), TZ);
    // 20:30 UTC is 01:30 the next day in Karachi (UTC+5).
    expect(input.text).toContain("28 Nov 01:30");
  });

  it("counts pending approvals", async () => {
    const db = await seed();
    const input = await buildBriefInput(db, new Date("2026-11-27T00:00:00Z"), TZ);
    expect(input.pending).toBe(1);
    expect(input.text).toContain("Pending approvals: 1");
  });

  it("an empty period says there is no new activity", async () => {
    const db = await createTestDb();
    const input = await buildBriefInput(db, new Date("2026-11-27T00:00:00Z"), TZ);
    expect(input.events).toBe(0);
    expect(input.text).toContain("No new activity");
  });
});

describe("runBrief", () => {
  it("stores the manager's brief in settings.latestBrief", async () => {
    const db = await seed();
    let seen = "";
    await runBrief(
      { db, runAgent: (async (o: { input: string }) => ((seen = o.input), { text: "Ali ne logo ka poocha." })) as never },
      new Date("2026-11-27T00:00:00Z"),
      TZ,
    );
    expect(seen).toContain("logo kab tak?");
    const [row] = await db.select().from(settings).where(eq(settings.key, "latestBrief"));
    expect(row!.value).toMatchObject({ text: "Ali ne logo ka poocha." });
  });
});

describe("Nexi's tone", () => {
  it("defaults to playful and follows the owner's setting", async () => {
    const db = await createTestDb();
    await db.insert(chatMessages).values({ role: "owner", body: "hi" });
    const inputs: string[] = [];
    const deps = { db, runAgent: (async (o: { input: string }) => (inputs.push(o.input), { text: "ok" })) as never };
    await answerOwnerMessages(deps, TZ);
    expect(inputs[0]).toContain("Tone: playful");

    await db.insert(settings).values({ key: "nexiTone", value: "professional" });
    await db.insert(chatMessages).values({ role: "owner", body: "again" });
    await answerOwnerMessages(deps, TZ);
    expect(inputs[1]).toContain("Tone: professional");
  });

  it("the brief carries the tone too", async () => {
    const db = await createTestDb();
    await db.insert(settings).values({ key: "nexiTone", value: "professional" });
    let seen = "";
    await runBrief({ db, runAgent: (async (o: { input: string }) => ((seen = o.input), { text: "x" })) as never }, new Date(0), TZ);
    expect(seen).toContain("Tone: professional");
  });
});

describe("manager chat", () => {
  it("answers each unanswered owner message once", async () => {
    const db = await createTestDb();
    await db.insert(chatMessages).values({ role: "owner", body: "kya update hai?" });
    let calls = 0;
    const deps = { db, runAgent: (async () => (calls++, { text: "Sab theek hai." })) as never };
    await answerOwnerMessages(deps, TZ);
    await answerOwnerMessages(deps, TZ);
    expect(calls).toBe(1);
    const rows = (await db.select().from(chatMessages)).sort((a, b) => a.id - b.id);
    expect(rows.map((r) => [r.role, r.body])).toEqual([
      ["owner", "kya update hai?"],
      ["manager", "Sab theek hai."],
    ]);
    expect(rows[0]!.answeredAt).not.toBeNull();
  });
});

describe("manager chat claims (I11)", () => {
  it("two jobs running at once answer each owner message only once", async () => {
    const db = await createTestDb();
    await db.insert(chatMessages).values([{ role: "owner", body: "pehla sawal" }, { role: "owner", body: "doosra sawal" }]);
    let calls = 0;
    const deps = {
      db,
      runAgent: (async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 20));
        return { text: `jawab ${calls}` };
      }) as never,
    };
    await Promise.all([answerOwnerMessages(deps, TZ), answerOwnerMessages(deps, TZ)]);
    expect(calls).toBe(2);
    const replies = (await db.select().from(chatMessages)).filter((r) => r.role === "manager");
    expect(replies).toHaveLength(2);
  });

  it("a failed answer frees the message so it is answered later", async () => {
    const db = await createTestDb();
    await db.insert(chatMessages).values({ role: "owner", body: "sawal" });
    const failing = { db, runAgent: (async () => { throw new Error("Claude busy"); }) as never };
    await expect(answerOwnerMessages(failing, TZ)).rejects.toThrow("Claude busy");
    const ok = { db, runAgent: (async () => ({ text: "ab jawab" })) as never };
    await answerOwnerMessages(ok, TZ);
    expect((await db.select().from(chatMessages)).filter((r) => r.role === "manager").map((r) => r.body)).toEqual(["ab jawab"]);
  });
});

describe("brief lists coding work", () => {
  it("tasks created or ended in the period appear with project, status and PR link", async () => {
    const db = await createTestDb();
    const [p] = await db.insert(codeProjects).values({ name: "juc site", kind: "repo", deployTarget: "vps" }).returning();
    await db.insert(codingTasks).values([
      { projectId: p!.id, summary: "Fix the button", size: "small", status: "done", prUrl: "https://github.com/x/juc/pull/9", createdAt: new Date("2026-11-27T21:00:00Z"), endedAt: new Date("2026-11-27T21:30:00Z") },
      { projectId: p!.id, summary: "Old work", size: "small", status: "done", createdAt: new Date("2026-11-20T10:00:00Z"), endedAt: new Date("2026-11-20T11:00:00Z") },
    ]);
    const input = await buildBriefInput(db, new Date("2026-11-27T00:00:00Z"), TZ);
    expect(input.text).toContain("juc site: Fix the button - done - https://github.com/x/juc/pull/9");
    expect(input.text).not.toContain("Old work");
  });
});

describe("manager chat hands coding work over", () => {
  it("the owner gets Nexi's reply and the coding task is created; the input lists known projects", async () => {
    const db = await createTestDb();
    await db.insert(codeProjects).values({ name: "juc site", aliases: ["juc"], kind: "repo", repo: "x/juc", deployTarget: "vps" });
    await db.insert(chatMessages).values({ role: "owner", body: "juc par contact button theek karo" });
    let input = "";
    let schemaPassed = false;
    const deps = {
      db,
      runAgent: (async (o: { input: string; outputSchema?: unknown }) => {
        input = o.input;
        schemaPassed = Boolean(o.outputSchema);
        return { text: "", data: { reply: "Ji boss, Alice ko de diya.", coding: { projectName: "juc", summary: "Fix the contact button", size: "small" } } };
      }) as never,
    };
    await answerOwnerMessages(deps, TZ);
    expect(schemaPassed).toBe(true);
    expect(input).toContain("juc site (also: juc)");
    const lines = (await db.select().from(chatMessages)).sort((a, b) => a.id - b.id);
    expect(lines.at(-1)).toMatchObject({ role: "manager", body: "Ji boss, Alice ko de diya." });
    const [t] = await db.select().from(codingTasks);
    expect(t).toMatchObject({ status: "queued", summary: "Fix the contact button" });
  });
});


describe("Nexi hands YouTube work to Mahi from chat", () => {
  it("shows Studio channels in her input and queues the ideas she asks for", async () => {
    const { ytChannels, ytRequests } = await import("@nexi/db");
    const db = await createTestDb();
    await db.insert(ytChannels).values({ name: "Lost Empires", niche: "history" });
    await db.insert(chatMessages).values({ role: "owner", body: "Lost Empires ke liye Mughals par ideas do" });
    let seen = "";
    const turn = { reply: "Mahi ko bol diya hai, ideas Studio mein aa jayenge.", studio: { channelName: "Lost Empires", kind: "ideas", note: "Mughal history" } };
    await answerOwnerMessages({ db, runAgent: (async (o: { input: string }) => ((seen = o.input), { text: "", data: turn })) as never }, TZ);
    expect(seen).toContain("Studio channels and their ideas");
    expect(seen).toContain("- Lost Empires: history");
    const reqs = await db.select().from(ytRequests);
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toMatchObject({ kind: "ideas", note: "Mughal history", status: "pending" });
  });
});
