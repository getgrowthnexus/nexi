import { approvals, auditLog, chatMessages, clients, codeProjects, codingTasks, messages, settings, type Db } from "@nexi/db";
import { and, asc, desc, eq, gte, isNull, or } from "drizzle-orm";
import { portalBriefLines, withoutAttachments, type PortalSnapshot } from "@nexi/shared";
import type { runAgent as RunAgent } from "../agents/run-agent";
import { intakeCoding, knownProjectsText, ManagerTurn } from "./coding-intake";
import { intakeStudio, knownStudioText, studioBriefLines } from "./youtube";

type Deps = { db: Db; runAgent: typeof RunAgent; onApprovalCreated?: (approvalId: number) => Promise<void> };

export const DEFAULT_TZ = "Asia/Karachi";

/** "28 Nov 01:30" in the owner's timezone. */
export function formatTime(d: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("hour")}:${get("minute")}`;
}

/** Everything that happened since `since`, as plain text for the Manager agent. */
export async function buildBriefInput(db: Db, since: Date, tz: string) {
  const msgs = await db
    .select({ body: messages.body, direction: messages.direction, at: messages.receivedAt, client: clients.name })
    .from(messages)
    .leftJoin(clients, eq(clients.id, messages.clientId))
    .where(gte(messages.receivedAt, since))
    .orderBy(asc(messages.receivedAt));
  const events = await db.select().from(auditLog).where(gte(auditLog.at, since)).orderBy(asc(auditLog.at));
  const pendingRows = await db
    .select({ reason: approvals.reason, preview: approvals.preview })
    .from(approvals)
    .where(eq(approvals.status, "pending"));

  const coding = await db
    .select({ name: codeProjects.name, summary: codingTasks.summary, status: codingTasks.status, prUrl: codingTasks.prUrl, liveUrl: codingTasks.liveUrl })
    .from(codingTasks)
    .innerJoin(codeProjects, eq(codeProjects.id, codingTasks.projectId))
    .where(or(gte(codingTasks.createdAt, since), gte(codingTasks.endedAt, since)))
    .orderBy(asc(codingTasks.createdAt));

  const lines: string[] = [`Since: ${formatTime(since, tz)} (${tz})`, `Pending approvals: ${pendingRows.length}`];
  for (const p of pendingRows) lines.push(`- waiting: ${p.reason} | draft: ${p.preview}`);
  if (coding.length) {
    lines.push("", "Coding work (Alice and Iqra):");
    for (const c of coding) lines.push(`- ${c.name}: ${c.summary} - ${c.status}${c.prUrl ? ` - ${c.prUrl}` : ""}${c.liveUrl ? ` - live ${c.liveUrl}` : ""}`);
  }
  lines.push(...(await studioBriefLines(db, since)));
  lines.push(...portalBriefLines((await getSetting<PortalSnapshot>(db, "portalSnapshot")) ?? null));
  if (msgs.length === 0 && events.length === 0) {
    lines.push("No new activity since the last visit.");
  } else {
    lines.push("", "Messages:");
    for (const m of msgs) lines.push(`[${formatTime(m.at, tz)}] ${m.direction === "in" ? m.client ?? "Client" : "Owner/agent"}: ${m.body}`);
    lines.push("", "Agent activity:");
    for (const e of events) lines.push(`[${formatTime(e.at, tz)}] ${e.actor} ${e.action}${e.target ? ` #${e.target}` : ""}`);
  }
  return { text: lines.join("\n"), events: msgs.length + events.length, pending: pendingRows.length };
}

export async function getSetting<T>(db: Db, key: string): Promise<T | undefined> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return row?.value as T | undefined;
}

export async function setSetting(db: Db, key: string, value: unknown) {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export type NexiTone = "playful" | "professional";

/** The owner's choice in Settings; playful unless they switched it off. */
export async function nexiTone(db: Db): Promise<NexiTone> {
  return (await getSetting<string>(db, "nexiTone")) === "professional" ? "professional" : "playful";
}

/** Runs the Manager on the activity since `since` and stores the result in settings.latestBrief. */
export async function runBrief(deps: Deps, since: Date, tz: string) {
  const input = await buildBriefInput(deps.db, since, tz);
  const { text } = await deps.runAgent(
    {
      agent: "manager",
      account: "general",
      input: `Tone: ${await nexiTone(deps.db)}\n\nWrite the owner's brief from this activity.\n\n${input.text}`,
    },
    { db: deps.db },
  );
  const brief = { text, createdAt: new Date().toISOString(), since: since.toISOString(), pending: input.pending };
  await setSetting(deps.db, "latestBrief", brief);
  return brief;
}

/** Answers owner chat messages that have no Manager reply yet, oldest first. */
export async function answerOwnerMessages(deps: Deps, tz: string) {
  const { db } = deps;
  const waiting = await db
    .select()
    .from(chatMessages)
    .where(and(eq(chatMessages.role, "owner"), isNull(chatMessages.answeredAt)))
    .orderBy(asc(chatMessages.createdAt));
  for (const q of waiting) {
    // Claim the message first, so two jobs running at once never both answer it.
    const claimed = await db
      .update(chatMessages)
      .set({ answeredAt: new Date() })
      .where(and(eq(chatMessages.id, q.id), isNull(chatMessages.answeredAt)))
      .returning({ id: chatMessages.id });
    if (claimed.length === 0) continue;
    try {
      await answerOne(q);
    } catch (err) {
      // Free it again so a later job can answer it.
      await db.update(chatMessages).set({ answeredAt: null }).where(eq(chatMessages.id, q.id));
      throw err;
    }
  }

  async function answerOne(q: typeof chatMessages.$inferSelect) {
    const history = (await db.select().from(chatMessages).orderBy(desc(chatMessages.createdAt)).limit(12)).reverse();
    const context = await buildBriefInput(db, new Date(Date.now() - 24 * 60 * 60 * 1000), tz);
    const input = [
      `Tone: ${await nexiTone(db)}`,
      "",
      "Activity in the last 24 hours:",
      context.text,
      "",
      "Code projects you know (for coding work):",
      await knownProjectsText(db),
      "",
      "Studio channels and their ideas (for Mahi's YouTube work):",
      await knownStudioText(db),
      "",
      "Conversation so far:",
      ...history.map((h) => `${h.role === "owner" ? "Owner" : "Manager"}: ${withoutAttachments(h.body)}`),
      "",
      `Answer the owner's latest message: ${q.body}`,
    ].join("\n");
    const { text, data } = await deps.runAgent({ agent: "manager", account: "general", input, outputSchema: ManagerTurn }, { db });
    await db.insert(chatMessages).values({ role: "manager", body: data?.reply ?? text });
    if (data) await intakeCoding(db, data, { onApprovalCreated: deps.onApprovalCreated });
    if (data?.studio) await intakeStudio(db, data.studio);
    await db.update(chatMessages).set({ answeredAt: new Date() }).where(eq(chatMessages.id, q.id));
  }
}
