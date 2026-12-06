import { describe, expect, it } from "vitest";
import { auditLog, ytChannels, ytIdeas, ytRequests } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import { eq } from "drizzle-orm";
import { UsageLimitError } from "../usage-gate";
import { IdeaList, pendingStudioRequests, runStudioRequest, VideoScript } from "./youtube";

const script = {
  script: "[0:00] HOOK\n" + "In 1857 a single rumour changed an empire. ".repeat(10),
  titleOptions: ["The Rumour That Ended an Empire"],
  description: "How one rumour set India on fire. #history",
  thumbnailIdeas: ["A cartridge in close-up, text: ONE RUMOUR"],
};

async function setup() {
  const db = await createTestDb();
  const [c] = await db.insert(ytChannels).values({ name: "Lost Empires", niche: "South Asian history documentaries", language: "English" }).returning();
  return { db, channelId: c!.id };
}

function fakeAgent(reply: unknown, seen: { input?: string; account?: string; agent?: string }[] = []) {
  return (async (o: { input: string; account: string; agent: string }) => (seen.push(o), { text: "", data: reply })) as never;
}

describe("Studio (Mahi)", () => {
  it("ideas: asks Mahi on the second login with the channel and old titles, saves the new ideas", async () => {
    const { db, channelId } = await setup();
    await db.insert(ytIdeas).values({ channelId, title: "Who built the Taj Mahal?", hook: "h", why: "w" });
    const [r] = await db.insert(ytRequests).values({ channelId, kind: "ideas", note: "more on 1857" }).returning();
    expect(await pendingStudioRequests(db)).toEqual([r!.id]);
    const seen: { input?: string; account?: string; agent?: string }[] = [];
    await runStudioRequest({ db, runAgent: fakeAgent({ ideas: [{ title: "The Rumour That Ended an Empire", hook: "One rumour...", why: "Strong mystery" }] }, seen) }, r!.id);
    expect(seen[0]).toMatchObject({ agent: "youtube", account: "coding" });
    expect(seen[0]!.input).toContain("South Asian history documentaries");
    expect(seen[0]!.input).toContain("more on 1857");
    expect(seen[0]!.input).toContain("- Who built the Taj Mahal?");
    const ideas = await db.select().from(ytIdeas).where(eq(ytIdeas.channelId, channelId));
    expect(ideas.map((i) => i.title)).toContain("The Rumour That Ended an Empire");
    const [done] = await db.select().from(ytRequests).where(eq(ytRequests.id, r!.id));
    expect(done!.status).toBe("done");
    expect(await pendingStudioRequests(db)).toEqual([]);
  });

  it("script: saves the script and extras on the idea; runs once", async () => {
    const { db, channelId } = await setup();
    const [idea] = await db.insert(ytIdeas).values({ channelId, title: "The Rumour", hook: "h", why: "w" }).returning();
    const [r] = await db.insert(ytRequests).values({ channelId, kind: "script", ideaId: idea!.id }).returning();
    const seen: { input?: string }[] = [];
    await runStudioRequest({ db, runAgent: fakeAgent(script, seen) }, r!.id);
    await runStudioRequest({ db, runAgent: fakeAgent(script, seen) }, r!.id);
    expect(seen).toHaveLength(1);
    const [row] = await db.select().from(ytIdeas).where(eq(ytIdeas.id, idea!.id));
    expect(row).toMatchObject({ status: "scripted", script: script.script });
    expect(row!.extras!.titleOptions).toEqual(script.titleOptions);
    const audit = await db.select().from(auditLog).where(eq(auditLog.action, "youtube.script_ready"));
    expect(audit).toHaveLength(1);
  });

  it("a failure is saved with its reason; a usage limit waits and stays pending", async () => {
    const { db, channelId } = await setup();
    const [idea] = await db.insert(ytIdeas).values({ channelId, title: "T", hook: "h", why: "w" }).returning();
    const [r] = await db.insert(ytRequests).values({ channelId, kind: "script", ideaId: idea!.id }).returning();
    const limited = (async () => {
      throw new UsageLimitError(new Date("2030-01-01"));
    }) as never;
    await expect(runStudioRequest({ db, runAgent: limited }, r!.id)).rejects.toBeInstanceOf(UsageLimitError);
    expect((await db.select().from(ytRequests).where(eq(ytRequests.id, r!.id)))[0]!.status).toBe("pending");
    expect((await db.select().from(ytIdeas).where(eq(ytIdeas.id, idea!.id)))[0]!.status).toBe("new");
    const broken = (async () => {
      throw new Error("schema mismatch");
    }) as never;
    await runStudioRequest({ db, runAgent: broken }, r!.id);
    const [req] = await db.select().from(ytRequests).where(eq(ytRequests.id, r!.id));
    expect(req).toMatchObject({ status: "failed", error: "schema mismatch" });
    expect((await db.select().from(ytIdeas).where(eq(ytIdeas.id, idea!.id)))[0]!.status).toBe("failed");
  });

  it("schemas accept a real-looking answer and refuse an empty one", () => {
    expect(VideoScript.safeParse(script).success).toBe(true);
    expect(IdeaList.safeParse({ ideas: [] }).success).toBe(false);
  });
});

describe("Nexi hands Studio work to Mahi", () => {
  it("ideas by channel name with a note; a second ask while busy is refused", async () => {
    const { db, channelId } = await setup();
    const { intakeStudio } = await import("./youtube");
    expect(await intakeStudio(db, { channelName: "lost empires", kind: "ideas", note: "Mughals" })).toMatchObject({ requestId: expect.any(Number) });
    const [r] = await db.select().from(ytRequests);
    expect(r).toMatchObject({ channelId, kind: "ideas", note: "Mughals", status: "pending" });
    expect(await intakeStudio(db, { channelName: "Lost Empires", kind: "ideas" })).toEqual({ problem: "busy" });
  });

  it("a script needs one matching idea; unknown channels and ideas create nothing", async () => {
    const { db, channelId } = await setup();
    await db.insert(ytChannels).values({ name: "AI Shorts", niche: "AI tools" });
    const { intakeStudio } = await import("./youtube");
    await db.insert(ytIdeas).values([
      { channelId, title: "The Lost Library of Nalanda", hook: "h", why: "w" },
      { channelId, title: "The Woman Who Ruled Delhi", hook: "h", why: "w" },
    ]);
    expect(await intakeStudio(db, { channelName: "Cooking", kind: "ideas" })).toEqual({ problem: "no_channel" });
    expect(await intakeStudio(db, { channelName: "Lost Empires", kind: "script", ideaTitle: "the" })).toEqual({ problem: "no_idea" });
    expect(await intakeStudio(db, { channelName: "Lost Empires", kind: "script", ideaTitle: "nalanda" })).toMatchObject({ requestId: expect.any(Number) });
    const [idea] = await db.select().from(ytIdeas).where(eq(ytIdeas.title, "The Lost Library of Nalanda"));
    expect(idea!.status).toBe("scripting");
    expect(await intakeStudio(db, { channelName: "Lost Empires", kind: "script", ideaTitle: "The Lost Library of Nalanda" })).toEqual({ problem: "no_idea" });
  });

  it("Nexi sees channels and ideas, and the brief tells what Mahi finished", async () => {
    const { db, channelId } = await setup();
    const { knownStudioText, studioBriefLines } = await import("./youtube");
    await db.insert(ytIdeas).values({ channelId, title: "The Rumour", hook: "h", why: "w", status: "scripted" });
    expect(await knownStudioText(db)).toContain(`"The Rumour" (scripted)`);
    expect((await studioBriefLines(db, new Date(0))).join("\n")).toContain(`script "The Rumour" is ready`);
  });
});
