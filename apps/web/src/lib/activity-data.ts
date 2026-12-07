import "server-only";
import { approvals, auditLog, clients, codingTasks, getDb, messages } from "@nexi/db";
import { desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { describeActivity, type ActivityGroup, type ActivityLine, type ActivityNames } from "./activity-text";

export type ActivityItem = ActivityLine & { id: number; at: string; actor: string };

/** The latest things the team and the owner did, as plain sentences (routine agent runs left out). */
export async function activityFeed(show: ActivityGroup | "all", limit = 150): Promise<ActivityItem[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(auditLog)
    .where(notInArray(auditLog.action, ["agent.ok", "whatsapp.superseded"]))
    .orderBy(desc(auditLog.at), desc(auditLog.id))
    .limit(show === "all" ? limit : limit * 3);

  const ids = (pred: (a: string) => boolean) => [...new Set(rows.filter((r) => pred(r.action) && r.target && /^\d+$/.test(r.target)).map((r) => Number(r.target)))];
  const messageIds = ids((a) => a.startsWith("whatsapp."));
  const approvalIds = ids((a) => a.startsWith("approval."));
  const taskIds = ids((a) => a.startsWith("coding."));

  const [msgRows, apprRows, taskRows] = await Promise.all([
    messageIds.length
      ? db.select({ id: messages.id, name: clients.name }).from(messages).innerJoin(clients, eq(clients.id, messages.clientId)).where(inArray(messages.id, messageIds))
      : [],
    approvalIds.length
      ? db
          .select({ id: approvals.id, name: clients.name, reason: approvals.reason })
          .from(approvals)
          .leftJoin(clients, eq(clients.id, sql`(${approvals.payload}->>'clientId')::int`))
          .where(inArray(approvals.id, approvalIds))
      : [],
    taskIds.length ? db.select({ id: codingTasks.id, summary: codingTasks.summary }).from(codingTasks).where(inArray(codingTasks.id, taskIds)) : [],
  ]);
  const short = (s: string) => (s.length > 70 ? `${s.slice(0, 67)}…` : s);
  const names: ActivityNames = {
    message: Object.fromEntries(msgRows.map((m) => [String(m.id), m.name])),
    approval: Object.fromEntries(apprRows.map((a) => [String(a.id), a.name ?? short(a.reason)])),
    task: Object.fromEntries(taskRows.map((t) => [String(t.id), short(t.summary)])),
  };

  const out: ActivityItem[] = [];
  for (const r of rows) {
    const line = describeActivity({ ...r, at: r.at.toISOString() }, names);
    if (!line || (show !== "all" && line.group !== show)) continue;
    out.push({ ...line, id: r.id, at: r.at.toISOString(), actor: r.actor });
    if (out.length >= limit) break;
  }
  return out;
}
