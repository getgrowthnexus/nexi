import "server-only";
import { clients, deliverables, getDb, invoices, messages, projects, tasks } from "@nexi/db";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, ne } from "drizzle-orm";

export const OWNER_TZ = "Asia/Karachi";

export const money = (amount: string | number, currency: string) => `${currency} ${Number(amount).toFixed(2)}`;
export const day = (d: Date, tz = OWNER_TZ) =>
  d.toLocaleDateString("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric" });

export async function listClients() {
  const db = getDb();
  const rows = await db.select().from(clients).orderBy(asc(clients.name));
  const open = await db
    .select({ clientId: projects.clientId, n: count() })
    .from(projects)
    .where(eq(projects.status, "active"))
    .groupBy(projects.clientId);
  return rows.map((c) => ({ ...c, activeProjects: Number(open.find((o) => o.clientId === c.id)?.n ?? 0) }));
}

export async function clientDetail(id: number) {
  const db = getDb();
  const [client] = await db.select().from(clients).where(eq(clients.id, id));
  if (!client) return null;
  const proj = await db.select().from(projects).where(eq(projects.clientId, id)).orderBy(desc(projects.createdAt));
  const ids = proj.map((p) => p.id);
  const [taskRows, files, invs, chat] = await Promise.all([
    ids.length ? db.select().from(tasks).where(inArray(tasks.projectId, ids)).orderBy(asc(tasks.dueAt)) : Promise.resolve([]),
    ids.length ? db.select().from(deliverables).where(inArray(deliverables.projectId, ids)) : Promise.resolve([]),
    db.select().from(invoices).where(eq(invoices.clientId, id)).orderBy(desc(invoices.createdAt)),
    db.select().from(messages).where(eq(messages.clientId, id)).orderBy(desc(messages.receivedAt)).limit(20),
  ]);
  return { client, projects: proj, tasks: taskRows, files, invoices: invs, chat: chat.reverse() };
}

export type CalendarItem = { at: Date; kind: "task" | "invoice"; title: string; clientName: string | null };

/** Open tasks and unpaid invoices with a due date, from the start of today onwards. */
export async function upcomingDeadlines(from: Date): Promise<CalendarItem[]> {
  const db = getDb();
  const t = await db
    .select({ at: tasks.dueAt, title: tasks.title, clientName: clients.name })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(and(isNotNull(tasks.dueAt), gte(tasks.dueAt, from), ne(tasks.status, "done")));
  const i = await db
    .select({ at: invoices.dueAt, amount: invoices.amount, currency: invoices.currency, clientName: clients.name })
    .from(invoices)
    .innerJoin(clients, eq(clients.id, invoices.clientId))
    .where(and(isNotNull(invoices.dueAt), gte(invoices.dueAt, from), ne(invoices.status, "paid")));
  return [
    ...t.map((r) => ({ at: r.at!, kind: "task" as const, title: r.title, clientName: r.clientName })),
    ...i.map((r) => ({ at: r.at!, kind: "invoice" as const, title: `Invoice · ${r.clientName} · ${money(r.amount, r.currency)}`, clientName: r.clientName })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}
