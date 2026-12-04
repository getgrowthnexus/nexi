ALTER TABLE "clients" ADD COLUMN "monitor_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "snoozed_until" timestamp with time zone;