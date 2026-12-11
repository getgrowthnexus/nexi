CREATE TYPE "public"."order_stage" AS ENUM('inquiry', 'quoted', 'in_progress', 'review', 'delivered', 'lost');--> statement-breakpoint
CREATE TABLE "orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer,
	"title" text NOT NULL,
	"stage" "order_stage" DEFAULT 'inquiry' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"contact_name" text,
	"contact_email" text,
	"contact_phone" text,
	"message" text,
	"service" text,
	"price" numeric(12, 2),
	"currency" text DEFAULT 'USD' NOT NULL,
	"due_at" timestamp with time zone,
	"external_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_external_ref_unique" UNIQUE("external_ref")
);
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;