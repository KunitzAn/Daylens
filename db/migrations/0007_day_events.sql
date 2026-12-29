ALTER TABLE "categories" ADD COLUMN "show_in_events" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "events" jsonb;