import { jsonb, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const approvalStatus = pgEnum("approval_status", ["pending", "approved", "rejected", "executed"]);

export const approvals = pgTable("approvals", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  preview: text("preview").notNull(),
  reason: text("reason").notNull(),
  status: approvalStatus("status").notNull().default("pending"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  executedAt: timestamp("executed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
