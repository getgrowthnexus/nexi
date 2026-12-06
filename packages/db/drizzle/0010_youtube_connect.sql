CREATE TABLE "yt_comments" (
	"id" serial PRIMARY KEY NOT NULL,
	"channel_id" integer NOT NULL,
	"yt_comment_id" text NOT NULL,
	"video_id" text NOT NULL,
	"video_title" text,
	"author" text NOT NULL,
	"text" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"approval_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yt_comments_yt_comment_id_unique" UNIQUE("yt_comment_id")
);
--> statement-breakpoint
ALTER TABLE "yt_channels" ADD COLUMN "yt_channel_id" text;--> statement-breakpoint
ALTER TABLE "yt_channels" ADD COLUMN "integration_id" integer;--> statement-breakpoint
ALTER TABLE "yt_channels" ADD COLUMN "stats" jsonb;--> statement-breakpoint
ALTER TABLE "yt_channels" ADD COLUMN "stats_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "yt_comments" ADD CONSTRAINT "yt_comments_channel_id_yt_channels_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."yt_channels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yt_channels" ADD CONSTRAINT "yt_channels_yt_channel_id_unique" UNIQUE("yt_channel_id");