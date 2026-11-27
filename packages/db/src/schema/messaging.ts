import { integer, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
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
});
