import { jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const agentRuns = pgTable("agent_runs", {
  id: serial("id").primaryKey(),
  agent: text("agent").notNull(),
  account: text("account").notNull(),
  jobId: text("job_id"),
  /** running | ok | error | paused */
  status: text("status").notNull(),
  summary: text("summary"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  details: jsonb("details").$type<Record<string, unknown>>(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row per singletonKey ever enqueued; makes enqueue idempotent. */
export const jobKeys = pgTable("job_keys", {
  key: text("key").primaryKey(),
  jobId: text("job_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const accountsState = pgTable("accounts_state", {
  /** general | coding */
  account: text("account").primaryKey(),
  pausedUntil: timestamp("paused_until", { withTimezone: true }),
});
