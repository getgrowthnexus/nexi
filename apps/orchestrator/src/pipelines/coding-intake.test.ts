import { describe, expect, it } from "vitest";
import { approvals, codeProjects, codingTasks, integrations } from "@nexi/db";
import { createTestDb } from "@nexi/db/testing";
import { intakeCoding, knownProjectsText, ManagerTurn } from "./coding-intake";

async function setup() {
  const db = await createTestDb();
  const [gh] = await db.insert(integrations).values({ kind: "github", label: "Main", login: "getgrowthnexus", secretEnc: "enc", last4: "abcd" }).returning();
  await db.insert(codeProjects).values({ name: "juc site", aliases: ["juc"], kind: "repo", githubAccountId: gh!.id, repo: "getgrowthnexus/juc", deployTarget: "vps" });
  const created: number[] = [];
  return { db, gh: gh!, created, onApprovalCreated: async (id: number) => void created.push(id) };
}

const turn = (coding?: ManagerTurn["coding"], newProject?: ManagerTurn["newProject"]): ManagerTurn => ({ reply: "Theek hai", coding, newProject });

describe("coding intake from Nexi's chat turn", () => {
  it("a small task for a known project is queued", async () => {
    const { db, onApprovalCreated } = await setup();
    const r = await intakeCoding(db, turn({ projectName: "JUC Site", summary: "Fix the contact button", size: "small" }), { onApprovalCreated });
    const [t] = await db.select().from(codingTasks);
    expect(r.taskId).toBe(t!.id);
    expect(t).toMatchObject({ status: "queued", size: "small", summary: "Fix the contact button" });
    expect(await db.select().from(approvals)).toHaveLength(0);
  });

  it("a big task waits with a coding_start approval and an alert", async () => {
    const { db, created, onApprovalCreated } = await setup();
    await intakeCoding(db, turn({ projectName: "juc site", summary: "Add a blog section", size: "big" }), { onApprovalCreated });
    const [t] = await db.select().from(codingTasks);
    const [a] = await db.select().from(approvals);
    expect(t!.status).toBe("waiting_start");
    expect(a).toMatchObject({ kind: "coding_start", status: "pending", preview: "Add a blog section" });
    expect(a!.payload).toEqual({ taskId: t!.id });
    expect(created).toEqual([a!.id]);
  });

  it("an alias matches case-insensitively", async () => {
    const { db, onApprovalCreated } = await setup();
    const r = await intakeCoding(db, turn({ projectName: "JUC", summary: "x", size: "small" }), { onApprovalCreated });
    expect(r.taskId).toBeDefined();
  });

  it("an unknown project creates no task", async () => {
    const { db, onApprovalCreated } = await setup();
    const r = await intakeCoding(db, turn({ projectName: "studio", summary: "x", size: "small" }), { onApprovalCreated });
    expect(r.taskId).toBeUndefined();
    expect(r.unknownProject).toBe("studio");
    expect(await db.select().from(codingTasks)).toHaveLength(0);
  });

  it("a new project from chat is saved, linked to the GitHub account by login, and its task queued", async () => {
    const { db, gh, onApprovalCreated } = await setup();
    const r = await intakeCoding(
      db,
      turn(
        { projectName: "Studio", summary: "Fix footer", size: "small" },
        { name: "Studio", aliases: ["overthought"], kind: "repo", githubLogin: "GetGrowthNexus", repo: "getgrowthnexus/studio", liveUrl: "https://studio.getgrowthnexus.com", deployTarget: "vps" },
      ),
      { onApprovalCreated },
    );
    const [p] = (await db.select().from(codeProjects)).filter((x) => x.name === "studio");
    expect(p).toMatchObject({ githubAccountId: gh.id, repo: "getgrowthnexus/studio", aliases: ["overthought"], deployTarget: "vps" });
    expect(r.taskId).toBeDefined();
  });

  it("a new project with the name of a known one updates nothing and adds no duplicate", async () => {
    const { db, onApprovalCreated } = await setup();
    await intakeCoding(db, turn(undefined, { name: "JUC site", aliases: [], kind: "pc_folder", pcPath: "C:\\x", deployTarget: "none" }), { onApprovalCreated });
    const rows = await db.select().from(codeProjects);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.kind).toBe("repo");
  });

  it("the known project list for Nexi's input names each project with its aliases", async () => {
    const { db } = await setup();
    expect(await knownProjectsText(db)).toContain("juc site (also: juc) - repo getgrowthnexus/juc");
  });

  it("final review I8: a name that matches two projects creates no task", async () => {
    const { db, onApprovalCreated } = await setup();
    await db.insert(codeProjects).values({ name: "juc admin", aliases: ["juc"], kind: "repo", repo: "x/juc-admin", deployTarget: "none" });
    const r = await intakeCoding(db, turn({ projectName: "juc", summary: "x", size: "small" }), { onApprovalCreated });
    expect(r.taskId).toBeUndefined();
    expect(r.unknownProject).toBe("juc");
    expect(await db.select().from(codingTasks)).toHaveLength(0);
  });
});

