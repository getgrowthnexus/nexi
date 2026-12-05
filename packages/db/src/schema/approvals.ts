import { jsonb, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const approvalStatus = pgEnum("approval_status", ["pending", "approved", "rejected", "executed", "failed"]);

export const approvals = pgTable("approvals", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  preview: text("preview").notNull(),
  reason: text("reason").notNull(),
  status: approvalStatus("status").notNull().default("pending"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  executedAt: timestamp("executed_at", { withTimezone: true }),
  /** Why the last attempt failed (status "failed"); the owner can retry from Home. */
  lastError: text("last_error"),
  /** "Later" on Home: the card hides until this time, then comes back by itself. */
  snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
