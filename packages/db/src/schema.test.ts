import { describe, expect, it } from "vitest";
import { createTestDb } from "./testing";
import { clients, codingEvents, codeProjects, codingTasks, integrations, messages } from "./schema";

describe("schema", () => {
  it("messages.waMessageId is unique", async () => {
    const db = await createTestDb();
    const [c] = await db.insert(clients).values({ name: "Ali", whatsappJid: "92300@s.whatsapp.net" }).returning();
    const row = { clientId: c!.id, waMessageId: "WA-1", direction: "in" as const, body: "hi", receivedAt: new Date() };
    await db.insert(messages).values(row);
    await expect(db.insert(messages).values(row)).rejects.toThrow();
  });

  it("clients.whatsappJid is unique", async () => {
    const db = await createTestDb();
    await db.insert(clients).values({ name: "A", whatsappJid: "same" });
    await expect(db.insert(clients).values({ name: "B", whatsappJid: "same" })).rejects.toThrow();
  });
});

describe("coding tables", () => {
  it("stores an account, a project, a task and its events", async () => {
    const db = await createTestDb();
    const [acc] = await db.insert(integrations).values({ kind: "github", label: "Main", login: "getgrowthnexus", secretEnc: "enc", last4: "abcd" }).returning();
    const [p] = await db
      .insert(codeProjects)
      .values({ name: "juc site", aliases: ["juc"], kind: "repo", githubAccountId: acc!.id, repo: "getgrowthnexus/juc", liveUrl: "https://juc.example", deployTarget: "vps" })
      .returning();
    const [t] = await db.insert(codingTasks).values({ projectId: p!.id, summary: "Fix the contact button", size: "small", status: "queued" }).returning();
    await db.insert(codingEvents).values([{ taskId: t!.id, agent: "alice", text: "Reading files" }, { taskId: t!.id, agent: "iqra", text: "Running tests" }]);
    expect(t!.attempts).toBe(0);
    expect(t!.cancelRequestedAt).toBeNull();
    expect((await db.select().from(codingEvents)).map((e) => e.agent)).toEqual(["alice", "iqra"]);
    await expect(db.insert(codeProjects).values({ name: "juc site", kind: "repo", deployTarget: "none" })).rejects.toThrow();
  });
});
