CREATE TABLE "yt_channels" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"niche" text NOT NULL,
	"audience" text,
	"style" text,
	"language" text DEFAULT 'English' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yt_channels_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "yt_ideas" (
	"id" serial PRIMARY KEY NOT NULL,
	"channel_id" integer NOT NULL,
	"title" text NOT NULL,
	"hook" text NOT NULL,
	"why" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"script" text,
	"extras" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "yt_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"channel_id" integer NOT NULL,
	"kind" text NOT NULL,
	"idea_id" integer,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "yt_ideas" ADD CONSTRAINT "yt_ideas_channel_id_yt_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."yt_channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yt_requests" ADD CONSTRAINT "yt_requests_channel_id_yt_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."yt_channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yt_requests" ADD CONSTRAINT "yt_requests_idea_id_yt_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."yt_ideas"("id") ON DELETE no action ON UPDATE no action;