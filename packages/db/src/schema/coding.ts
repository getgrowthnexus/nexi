import { integer, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { integrations } from "./system";

/** Phase 2: the owner's own code projects, learned by Nexi from chat (not the CRM `projects`). */
export const codeProjectKind = pgEnum("code_project_kind", ["repo", "pc_git", "pc_folder"]);
export const deployTarget = pgEnum("deploy_target", ["vercel", "netlify", "vps", "none"]);
export const taskSize = pgEnum("task_size", ["small", "big"]);
export const codingStatus = pgEnum("coding_status", [
  "waiting_start",
  "queued",
  "running",
  "done",
  "done_with_problem",
  "failed",
  "needs_ok",
  "cancelled",
]);

export const codeProjects = pgTable("code_projects", {
  id: serial("id").primaryKey(),
  /** Lower-cased display name; Nexi matches the owner's words against name and aliases. */
  name: text("name").notNull().unique(),
  aliases: text("aliases").array().notNull().default([]),
  kind: codeProjectKind("kind").notNull(),
  githubAccountId: integer("github_account_id").references(() => integrations.id),
  /** owner/name on GitHub. */
  repo: text("repo"),
  pcPath: text("pc_path"),
  liveUrl: text("live_url"),
  deployTarget: deployTarget("deploy_target").notNull().default("none"),
  deployAccountId: integer("deploy_account_id").references(() => integrations.id),
  deployProjectId: text("deploy_project_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const codingTasks = pgTable("coding_tasks", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .references(() => codeProjects.id),
  summary: text("summary").notNull(),
  size: taskSize("size").notNull(),
  status: codingStatus("status").notNull(),
  branch: text("branch"),
  prUrl: text("pr_url"),
  liveUrl: text("live_url"),
  backupPath: text("backup_path"),
  attempts: integer("attempts").notNull().default(0),
  /** Plain-text summary of what was done (from Alice and Iqra). */
  result: text("result"),
  lastError: text("last_error"),
  notBefore: timestamp("not_before", { withTimezone: true }),
  /** Set by the web when the owner cancels a running task; the orchestrator sends code.cancel. */
  cancelRequestedAt: timestamp("cancel_requested_at", { withTimezone: true }),
  cancelSentAt: timestamp("cancel_sent_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  lastProgressAt: timestamp("last_progress_at", { withTimezone: true }),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const codingEvents = pgTable("coding_events", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id")
    .notNull()
    .references(() => codingTasks.id),
  /** alice | iqra | bridge */
  agent: text("agent").notNull(),
  text: text("text").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});
