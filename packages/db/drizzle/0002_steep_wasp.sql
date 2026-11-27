CREATE TABLE "job_keys" (
	"key" text PRIMARY KEY NOT NULL,
	"job_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
