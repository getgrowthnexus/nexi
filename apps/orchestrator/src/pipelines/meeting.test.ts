import { describe, expect, it } from "vitest";
import { settings } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import { eq } from "drizzle-orm";
import { runMeeting } from "./meeting";

const script = {
  segments: [
    { agent: "manager", text: "Good morning boss, chaliye shuru karti hoon." },
    { agent: "whatsapp-client", text: "Ali Khan ne logo ka price poocha hai.", speech: "علی خان نے لوگو کی قیمت پوچھی ہے۔" },
    { agent: "manager", text: "Bas itna hi, aap ka faisla chahiye." },
  ],
};

describe("morning meeting", () => {
  it("asks Nexi for a script with the activity and tone, and stores it", async () => {
    const db = await createTestDb();
    let seen: { input: string; outputSchema?: unknown } | undefined;
    const runAgent = (async (o: { input: string; outputSchema?: unknown }) => ((seen = o), { text: "", data: script })) as never;
    await runMeeting({ db, runAgent }, new Date(0), "Asia/Karachi");
    expect(seen!.input).toContain("Tone: playful");
    expect(seen!.input).toContain("morning meeting");
    expect(seen!.outputSchema).toBeDefined();
    const [row] = await db.select().from(settings).where(eq(settings.key, "latestMeeting"));
    expect((row!.value as { segments: unknown[] }).segments).toEqual(script.segments);
  });

  it("the script schema only accepts live agents and needs Nexi to open", async () => {
    const db = await createTestDb();
    const { MeetingScript } = await import("./meeting");
    expect(MeetingScript.safeParse({ segments: [{ agent: "coding", text: "x" }] }).success).toBe(false);
    expect(MeetingScript.safeParse({ segments: [{ agent: "whatsapp-client", text: "x" }] }).success).toBe(false);
    expect(MeetingScript.safeParse(script).success).toBe(true);
    void db;
  });
});
