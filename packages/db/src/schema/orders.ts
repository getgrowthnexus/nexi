import { integer, numeric, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { clients } from "./crm";

export const ORDER_STAGES = ["inquiry", "quoted", "in_progress", "review", "delivered", "lost"] as const;
export const orderStage = pgEnum("order_stage", ORDER_STAGES);

/**
 * One order or lead for Growth Nexus work. A website form submission lands here as stage "inquiry";
 * the owner moves it along the board. clientId is set once the order is tied to a known client.
 */
export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").references(() => clients.id),
  title: text("title").notNull(),
  stage: orderStage("stage").notNull().default("inquiry"),
  /** Where it came from: website, whatsapp, fiverr, referral, manual. */
  source: text("source").notNull().default("manual"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  message: text("message"),
  /** The package or service picked on the website, if any. */
  service: text("service"),
  price: numeric("price", { precision: 12, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  dueAt: timestamp("due_at", { withTimezone: true }),
  /** The website's own id for this submission, so a resent form does not make a second order. */
  externalRef: text("external_ref").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
