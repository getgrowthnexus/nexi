import "server-only";
import { approvals, clients, deliverables, getDb, invoices, messages, projects, tasks } from "@nexi/db";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lte, ne, sql, sum } from "drizzle-orm";
import { clientPulse } from "./client-pulse";

export const money = (amount: string | number, currency: string) => `${currency} ${Number(amount).toFixed(2)}`;
export const day = (d: Date, tz: string) =>
  d.toLocaleDateString("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric" });

/** Every client's id and name, for the command box. */
export async function clientNames(): Promise<{ id: number; name: string }[]> {
  return getDb().select({ id: clients.id, name: clients.name }).from(clients).orderBy(asc(clients.name));
}

export async function listClients(now = new Date()) {
  const db = getDb();
  const [rows, open, lastIn, needs, cards] = await Promise.all([
    db.select().from(clients).orderBy(asc(clients.name)),
    db.select({ clientId: projects.clientId, n: count() }).from(projects).where(eq(projects.status, "active")).groupBy(projects.clientId),
    // The newest incoming message per client.
    db
      .selectDistinctOn([messages.clientId], { clientId: messages.clientId, at: messages.receivedAt, body: messages.body })
      .from(messages)
      .where(eq(messages.direction, "in"))
      .orderBy(messages.clientId, desc(messages.receivedAt)),
    db.select({ clientId: messages.clientId, n: count() }).from(messages).where(isNotNull(messages.needsOwnerSince)).groupBy(messages.clientId),
    db
      .select({ clientId: sql<string>`${approvals.payload}->>'clientId'`, n: count() })
      .from(approvals)
      .where(and(inArray(approvals.status, ["pending", "failed"]), eq(approvals.kind, "client_reply")))
      .groupBy(sql`${approvals.payload}->>'clientId'`),
  ]);
  const list = rows.map((c) => {
    const last = lastIn.find((l) => l.clientId === c.id);
    const pulse = clientPulse(
      {
        needsYou: Number(needs.find((n) => n.clientId === c.id)?.n ?? 0),
        cards: Number(cards.find((a) => Number(a.clientId) === c.id)?.n ?? 0),
        lastInAt: last?.at ?? null,
        lastText: last?.body ?? null,
      },
      now,
    );
    return { ...c, activeProjects: Number(open.find((o) => o.clientId === c.id)?.n ?? 0), pulse, lastInAt: last?.at ?? null };
  });
  // Who needs the owner first; then the most recent conversation.
  return list.sort((a, b) => a.pulse.rank - b.pulse.rank || (b.lastInAt?.getTime() ?? 0) - (a.lastInAt?.getTime() ?? 0) || a.name.localeCompare(b.name));
}

export async function clientDetail(id: number) {
  const db = getDb();
  const [client] = await db.select().from(clients).where(eq(clients.id, id));
  if (!client) return null;
  const proj = await db.select().from(projects).where(eq(projects.clientId, id)).orderBy(desc(projects.createdAt));
  const ids = proj.map((p) => p.id);
  const [taskRows, files, invs, chat, [pending]] = await Promise.all([
    ids.length ? db.select().from(tasks).where(inArray(tasks.projectId, ids)).orderBy(asc(tasks.dueAt)) : Promise.resolve([]),
    ids.length ? db.select().from(deliverables).where(inArray(deliverables.projectId, ids)) : Promise.resolve([]),
    db.select().from(invoices).where(eq(invoices.clientId, id)).orderBy(desc(invoices.createdAt)),
    db.select().from(messages).where(eq(messages.clientId, id)).orderBy(desc(messages.receivedAt)).limit(20),
    db
      .select({ n: count() })
      .from(approvals)
      .where(and(eq(approvals.status, "pending"), sql`${approvals.payload}->>'clientId' = ${String(id)}`)),
  ]);
  return { client, projects: proj, tasks: taskRows, files, invoices: invs, chat: chat.reverse(), pendingApprovals: Number(pending?.n ?? 0),
    /** Only a snooze that is still running; an expired one counts as off. */
    activeSnoozeUntil: client.snoozedUntil && client.snoozedUntil.getTime() > Date.now() ? client.snoozedUntil : null,
  };
}

/** Quick numbers for Home. Unpaid is grouped by currency so totals never mix currencies. */
export async function homeStats(now = new Date()) {
  const db = getDb();
  const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const [[c], [open], [due], unpaid] = await Promise.all([
    db.select({ n: count() }).from(clients),
    db.select({ n: count() }).from(tasks).where(ne(tasks.status, "done")),
    db
      .select({ n: count() })
      .from(tasks)
      .where(and(ne(tasks.status, "done"), isNotNull(tasks.dueAt), gte(tasks.dueAt, now), lte(tasks.dueAt, weekAhead))),
    db
      .select({ currency: invoices.currency, total: sum(invoices.amount) })
      .from(invoices)
      .where(ne(invoices.status, "paid"))
      .groupBy(invoices.currency),
  ]);
  return {
    clients: Number(c?.n ?? 0),
    openTasks: Number(open?.n ?? 0),
    dueThisWeek: Number(due?.n ?? 0),
    unpaid: unpaid.map((u) => money(u.total ?? 0, u.currency)).join(" + ") || "None",
  };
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
