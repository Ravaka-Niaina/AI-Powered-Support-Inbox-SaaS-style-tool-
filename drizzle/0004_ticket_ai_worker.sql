ALTER TABLE "outbox_events" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "ticket_ai_runs" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "ticket_ai_runs" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "needs_manual_triage" boolean DEFAULT false NOT NULL;