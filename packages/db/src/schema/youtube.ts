import { integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

/** A YouTube channel Mahi writes for. Analytics and uploads come later with the owner's Google login. */
export const ytChannels = pgTable("yt_channels", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  niche: text("niche").notNull(),
  audience: text("audience"),
  /** Voice and format, e.g. "calm documentary narration, 12-15 minutes". */
  style: text("style"),
  /** Language the scripts are written in. */
  language: text("language").notNull().default("English"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ScriptExtras = { titleOptions: string[]; description: string; thumbnailIdeas: string[] };

/** A video idea; status new | scripting | scripted | dropped | failed. */
export const ytIdeas = pgTable("yt_ideas", {
  id: serial("id").primaryKey(),
  channelId: integer("channel_id")
    .notNull()
    .references(() => ytChannels.id),
  title: text("title").notNull(),
  hook: text("hook").notNull(),
  why: text("why").notNull(),
  status: text("status").notNull().default("new"),
  script: text("script"),
  extras: jsonb("extras").$type<ScriptExtras>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Work the owner asked Mahi for; the orchestrator polls pending rows. kind ideas | script; status pending | done | failed. */
export const ytRequests = pgTable("yt_requests", {
  id: serial("id").primaryKey(),
  channelId: integer("channel_id")
    .notNull()
    .references(() => ytChannels.id),
  kind: text("kind").notNull(),
  ideaId: integer("idea_id").references(() => ytIdeas.id),
  /** The owner's extra direction ("more on Mughal history"). */
  note: text("note"),
  status: text("status").notNull().default("pending"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  doneAt: timestamp("done_at", { withTimezone: true }),
});
