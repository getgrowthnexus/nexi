import { integer, jsonb, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { clients } from "./crm";

export const messageDirection = pgEnum("message_direction", ["in", "out"]);

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clients.id),
  waMessageId: text("wa_message_id").notNull().unique(),
  direction: messageDirection("direction").notNull(),
  body: text("body").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  handledAt: timestamp("handled_at", { withTimezone: true }),
  /** Work saved between retries so a retry never re-runs agents or re-creates tasks. */
  analysis: jsonb("analysis").$type<Record<string, unknown>>(),
  draft: text("draft"),
  taskId: integer("task_id"),
  attempts: integer("attempts").notNull().default(0),
  /** Set when Nexi gave up on this message; Home lists it until the owner says they answered it. */
  needsOwnerSince: timestamp("needs_owner_since", { withTimezone: true }),
});
