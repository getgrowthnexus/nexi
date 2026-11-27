ALTER TYPE "public"."approval_status" ADD VALUE 'failed';--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "analysis" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "draft" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "task_id" integer;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "last_error" text;