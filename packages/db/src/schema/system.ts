import { jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  keys: jsonb("keys").$type<{ p256dh: string; auth: string }>().notNull(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
});

/** Third-party tokens (GitHub, Vercel, ...). secretEnc is encrypt()-ed. Never Claude credentials. */
export const integrations = pgTable("integrations", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  label: text("label").notNull(),
  secretEnc: text("secret_enc").notNull(),
  /** GitHub login, Vercel team or Netlify account name, read from the provider when the token is added. */
  login: text("login"),
  /** Last 4 characters of the token: the only part the browser ever sees. */
  last4: text("last4").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
