ALTER TABLE "ticket_idempotency" ALTER COLUMN "ticket_id" DROP NOT NULL;
--> statement-breakpoint
CREATE TABLE "public_intake_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"window_ends_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "public_intake_rate_limits_window_ends_idx" ON "public_intake_rate_limits" USING btree ("window_ends_at");
