CREATE TYPE "public"."code_project_kind" AS ENUM('repo', 'pc_git', 'pc_folder');--> statement-breakpoint
CREATE TYPE "public"."coding_status" AS ENUM('waiting_start', 'queued', 'running', 'done', 'done_with_problem', 'failed', 'needs_ok', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."deploy_target" AS ENUM('vercel', 'netlify', 'vps', 'none');--> statement-breakpoint
CREATE TYPE "public"."task_size" AS ENUM('small', 'big');--> statement-breakpoint
CREATE TABLE "code_projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}' NOT NULL,
	"kind" "code_project_kind" NOT NULL,
	"github_account_id" integer,
	"repo" text,
	"pc_path" text,
	"live_url" text,
	"deploy_target" "deploy_target" DEFAULT 'none' NOT NULL,
	"deploy_account_id" integer,
	"deploy_project_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "code_projects_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "coding_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"task_id" integer NOT NULL,
	"agent" text NOT NULL,
	"text" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coding_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"summary" text NOT NULL,
	"size" "task_size" NOT NULL,
	"status" "coding_status" NOT NULL,
	"branch" text,
	"pr_url" text,
	"live_url" text,
	"backup_path" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"result" text,
	"last_error" text,
	"not_before" timestamp with time zone,
	"cancel_requested_at" timestamp with time zone,
	"cancel_sent_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"last_progress_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "integrations" ADD COLUMN "login" text;--> statement-breakpoint
ALTER TABLE "integrations" ADD COLUMN "last4" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "integrations" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "code_projects" ADD CONSTRAINT "code_projects_github_account_id_integrations_id_fk" FOREIGN KEY ("github_account_id") REFERENCES "public"."integrations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_projects" ADD CONSTRAINT "code_projects_deploy_account_id_integrations_id_fk" FOREIGN KEY ("deploy_account_id") REFERENCES "public"."integrations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coding_events" ADD CONSTRAINT "coding_events_task_id_coding_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."coding_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coding_tasks" ADD CONSTRAINT "coding_tasks_project_id_code_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."code_projects"("id") ON DELETE no action ON UPDATE no action;