CREATE TABLE "notification_digest_buckets" (
	"tenant_id" uuid NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"outbox_event_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_digest_buckets_tenant_window_pk" PRIMARY KEY("tenant_id","window_start"),
	CONSTRAINT "notification_digest_buckets_outbox_event_unique" UNIQUE("outbox_event_id")
);
--> statement-breakpoint
ALTER TABLE "notification_digest_buckets" ADD CONSTRAINT "notification_digest_buckets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_digest_buckets" ADD CONSTRAINT "notification_digest_buckets_outbox_event_id_outbox_events_id_fk" FOREIGN KEY ("outbox_event_id") REFERENCES "public"."outbox_events"("id") ON DELETE cascade ON UPDATE no action;