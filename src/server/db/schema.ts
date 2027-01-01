import {
  boolean,
  foreignKey,
  integer,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const memberRole = pgEnum("member_role", ["agent", "admin", "tenant"]);
export type MemberRole = (typeof memberRole.enumValues)[number];
export const ticketStatus = pgEnum("ticket_status", [
  "new",
  "in_progress",
  "resolved",
]);
export const ticketCategory = pgEnum("ticket_category", [
  "billing",
  "bug",
  "feature_request",
  "other",
]);
export const ticketPriority = pgEnum("ticket_priority", [
  "low",
  "normal",
  "high",
  "urgent",
]);
export const aiRunStatus = pgEnum("ai_run_status", [
  "pending",
  "completed",
  "failed",
]);
export const replyStatus = pgEnum("reply_status", [
  "draft",
  "pending",
  "sent",
  "failed",
]);
export const outboxStatus = pgEnum("outbox_status", [
  "pending",
  "processing",
  "completed",
  "failed",
]);

export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [unique("tenants_slug_unique").on(table.slug)],
);

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  emailVerified: timestamp("email_verified", { withTimezone: true }),
  image: text("image"),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (table) => [
    primaryKey({
      name: "accounts_provider_account_pk",
      columns: [table.provider, table.providerAccountId],
    }),
    index("accounts_user_id_idx").on(table.userId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    sessionToken: text("session_token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "verification_tokens_identifier_token_pk",
      columns: [table.identifier, table.token],
    }),
    unique("verification_tokens_token_unique").on(table.token),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRole("role").default("agent").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      name: "memberships_tenant_user_pk",
      columns: [table.tenantId, table.userId],
    }),
    index("memberships_user_id_idx").on(table.userId),
  ],
);

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    customerName: text("customer_name").notNull(),
    customerEmail: text("customer_email").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: ticketStatus("status").default("new").notNull(),
    category: ticketCategory("category"),
    priority: ticketPriority("priority"),
    categoryOverride: ticketCategory("category_override"),
    priorityOverride: ticketPriority("priority_override"),
    needsManualTriage: boolean("needs_manual_triage").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("tickets_tenant_id_id_unique").on(table.tenantId, table.id),
    index("tickets_tenant_status_created_idx").on(
      table.tenantId,
      table.status,
      table.createdAt,
    ),
  ],
);
0
export const ticketIdempotency = pgTable(
  "ticket_idempotency",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    ticketId: uuid("ticket_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      name: "ticket_idempotency_tenant_key_pk",
      columns: [table.tenantId, table.key],
    }),
    foreignKey({
      name: "ticket_idempotency_tenant_ticket_fk",
      columns: [table.tenantId, table.ticketId],
      foreignColumns: [tickets.tenantId, tickets.id],
    }).onDelete("cascade"),
  ],
);

export const publicIntakeRateLimits = pgTable(
  "public_intake_rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    windowEndsAt: timestamp("window_ends_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("public_intake_rate_limits_window_ends_idx").on(table.windowEndsAt)],
);

export const ticketAiRuns = pgTable(
  "ticket_ai_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id").notNull(),
    status: aiRunStatus("status").default("pending").notNull(),
    category: ticketCategory("category"),
    priority: ticketPriority("priority"),
    summary: text("summary"),
    draftReply: text("draft_reply"),
    confidence: numeric("confidence", { precision: 4, scale: 3 }),
    model: text("model"),
    attempts: integer("attempts").default(0).notNull(),
    providerMetadata: jsonb("provider_metadata"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      name: "ticket_ai_runs_tenant_ticket_fk",
      columns: [table.tenantId, table.ticketId],
      foreignColumns: [tickets.tenantId, tickets.id],
    }).onDelete("cascade"),
    index("ticket_ai_runs_tenant_ticket_idx").on(
      table.tenantId,
      table.ticketId,
      table.createdAt,
    ),
  ],
);

export const replies = pgTable(
  "replies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id").notNull(),
    authorUserId: text("author_user_id").notNull(),
    body: text("body").notNull(),
    status: replyStatus("status").default("draft").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      name: "replies_tenant_ticket_fk",
      columns: [table.tenantId, table.ticketId],
      foreignColumns: [tickets.tenantId, tickets.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "replies_tenant_author_fk",
      columns: [table.tenantId, table.authorUserId],
      foreignColumns: [memberships.tenantId, memberships.userId],
    }),
    index("replies_tenant_ticket_created_idx").on(
      table.tenantId,
      table.ticketId,
      table.createdAt,
    ),
  ],
);

export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id").notNull(),
    actorUserId: text("actor_user_id"),
    eventType: text("event_type").notNull(),
    details: jsonb("details").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      name: "activity_events_tenant_ticket_fk",
      columns: [table.tenantId, table.ticketId],
      foreignColumns: [tickets.tenantId, tickets.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "activity_events_tenant_actor_fk",
      columns: [table.tenantId, table.actorUserId],
      foreignColumns: [memberships.tenantId, memberships.userId],
    }),
    index("activity_events_tenant_ticket_created_idx").on(
      table.tenantId,
      table.ticketId,
      table.createdAt,
    ),
  ],
);

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id"),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").notNull().default({}),
    status: outboxStatus("status").default("pending").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    lastError: text("last_error"),
    availableAt: timestamp("available_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      name: "outbox_events_tenant_ticket_fk",
      columns: [table.tenantId, table.ticketId],
      foreignColumns: [tickets.tenantId, tickets.id],
    }).onDelete("cascade"),
    index("outbox_events_status_available_idx").on(
      table.status,
      table.availableAt,
    ),
  ],
);

export const notificationDigestBuckets = pgTable(
  "notification_digest_buckets",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    outboxEventId: uuid("outbox_event_id").references(() => outboxEvents.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      name: "notification_digest_buckets_tenant_window_pk",
      columns: [table.tenantId, table.windowStart],
    }),
    unique("notification_digest_buckets_outbox_event_unique").on(
      table.outboxEventId,
    ),
  ],
);

export const teamInvitations = pgTable(
  "team_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: memberRole("role").default("agent").notNull(),
    invitedByUserId: text("invited_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    unique("team_invitations_tenant_email_unique").on(
      table.tenantId,
      table.email,
    ),
    index("team_invitations_expires_at_idx").on(table.expiresAt),
  ],
);
