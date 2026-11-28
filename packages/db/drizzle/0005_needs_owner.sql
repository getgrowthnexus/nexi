ALTER TABLE "messages" ADD COLUMN "needs_owner_since" timestamp with time zone;--> statement-breakpoint
-- Messages Nexi already gave up on before this column existed.
UPDATE "messages" SET "needs_owner_since" = a."at" FROM "audit_log" a WHERE a."action" = 'whatsapp.gave_up' AND a."target" = "messages"."id"::text;
