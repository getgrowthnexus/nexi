import { pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const chatRole = pgEnum("chat_role", ["owner", "manager"]);

/** The owner's conversation with the Manager agent. The orchestrator answers unanswered owner rows. */
export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  role: chatRole("role").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
});
