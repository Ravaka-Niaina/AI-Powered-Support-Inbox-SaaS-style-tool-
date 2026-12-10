import fs from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/server/db/schema";

const tenantAId = "11111111-1111-4111-8111-111111111111";
const tenantBId = "22222222-2222-4222-8222-222222222222";
const userAId = "github-user-a";
const userBId = "github-user-b";
const legacyTenantId = "33333333-3333-4333-8333-333333333333";
const ticketAId = "aaaaaaaA-aaaa-4aaa-8aaa-aaaaaaaaaaaa".replace(
  "A",
  "a",
);

let client: PGlite;
let db: ReturnType<typeof drizzle<typeof schema>>;

async function applyMigrations() {
  const drizzleDirectory = path.resolve(process.cwd(), "drizzle");
  const journal = JSON.parse(
    await fs.readFile(
      path.join(drizzleDirectory, "meta", "_journal.json"),
      "utf8",
    ),
  ) as { entries: Array<{ tag: string }> };

  for (const entry of journal.entries) {
    if (entry.tag === "0006_deep_jean_grey") {
      await client.exec(`
        INSERT INTO tenants (id, name, slug)
        VALUES ('${legacyTenantId}', 'Legacy workspace', 'legacy-workspace');
        INSERT INTO users (id, name, email) VALUES
          ('legacy-owner', 'Legacy Owner', 'legacy-owner@example.com'),
          ('legacy-agent', 'Legacy Agent', 'legacy-agent@example.com');
        INSERT INTO memberships (tenant_id, user_id, role, created_at) VALUES
          ('${legacyTenantId}', 'legacy-agent', 'agent', '2026-01-02T00:00:00Z'),
          ('${legacyTenantId}', 'legacy-owner', 'agent', '2026-01-01T00:00:00Z');
      `);
    }

    const file = `${entry.tag}.sql`;
    const sql = await fs.readFile(path.join(drizzleDirectory, file), "utf8");
    await client.exec(sql.replaceAll("--> statement-breakpoint", ""));
  }
}

describe("tenant isolation", () => {
  beforeAll(async () => {
    client = new PGlite();
    await applyMigrations();
    db = drizzle(client, { schema });

    await db.insert(schema.tenants).values([
      { id: tenantAId, name: "Tenant A", slug: "tenant-a" },
      { id: tenantBId, name: "Tenant B", slug: "tenant-b" },
    ]);
    await db.insert(schema.users).values([
      { id: userAId, name: "Agent A", email: "agent-a@example.com" },
      { id: userBId, name: "Agent B", email: "agent-b@example.com" },
    ]);
    await db.insert(schema.memberships).values([
      { tenantId: tenantAId, userId: userAId, role: "agent" },
      { tenantId: tenantBId, userId: userBId, role: "agent" },
    ]);
    await db.insert(schema.tickets).values({
      id: ticketAId,
      tenantId: tenantAId,
      customerName: "Customer A",
      customerEmail: "customer@example.com",
      subject: "Tenant A ticket",
      body: "A private customer report",
      status: "new",
    });
  });

  it("promotes the earliest member of each existing workspace to admin", async () => {
    const legacyMemberships = await db
      .select({
        userId: schema.memberships.userId,
        role: schema.memberships.role,
      })
      .from(schema.memberships)
      .where(eq(schema.memberships.tenantId, legacyTenantId))
      .orderBy(asc(schema.memberships.createdAt));

    expect(legacyMemberships).toEqual([
      { userId: "legacy-owner", role: "admin" },
      { userId: "legacy-agent", role: "agent" },
    ]);
  });

  it("only reads tickets belonging to the requested tenant", async () => {
    const tenantATickets = await db
      .select({
        id: schema.tickets.id,
        tenantId: schema.tickets.tenantId,
      })
      .from(schema.tickets)
      .where(eq(schema.tickets.tenantId, tenantAId));

    const tenantBTickets = await db
      .select({
        id: schema.tickets.id,
        tenantId: schema.tickets.tenantId,
      })
      .from(schema.tickets)
      .where(eq(schema.tickets.tenantId, tenantBId));

    expect(tenantATickets).toEqual([
      { id: ticketAId, tenantId: tenantAId },
    ]);
    expect(tenantBTickets).toEqual([]);
  });

  it("reserves each idempotency key once and allows reservation completion", async () => {
    const key = "public-intake-request-1";
    const [reservation] = await db
      .insert(schema.ticketIdempotency)
      .values({ tenantId: tenantAId, key, ticketId: null })
      .onConflictDoNothing({
        target: [
          schema.ticketIdempotency.tenantId,
          schema.ticketIdempotency.key,
        ],
      })
      .returning({ key: schema.ticketIdempotency.key });
    const duplicateReservation = await db
      .insert(schema.ticketIdempotency)
      .values({ tenantId: tenantAId, key, ticketId: null })
      .onConflictDoNothing({
        target: [
          schema.ticketIdempotency.tenantId,
          schema.ticketIdempotency.key,
        ],
      })
      .returning({ key: schema.ticketIdempotency.key });

    await db
      .update(schema.ticketIdempotency)
      .set({ ticketId: ticketAId })
      .where(
        and(
          eq(schema.ticketIdempotency.tenantId, tenantAId),
          eq(schema.ticketIdempotency.key, key),
        ),
      );

    const [completedReservation] = await db
      .select({ ticketId: schema.ticketIdempotency.ticketId })
      .from(schema.ticketIdempotency)
      .where(
        and(
          eq(schema.ticketIdempotency.tenantId, tenantAId),
          eq(schema.ticketIdempotency.key, key),
        ),
      );

    expect(reservation).toEqual({ key });
    expect(duplicateReservation).toEqual([]);
    expect(completedReservation).toEqual({ ticketId: ticketAId });
  });

  it("persists public intake rate-limit buckets", async () => {
    const key = "hashed-client-key";
    const incrementBucket = () =>
      db
        .insert(schema.publicIntakeRateLimits)
        .values({
          key,
          count: 1,
          windowEndsAt: sql`now() + (60000 * interval '1 millisecond')`,
        })
        .onConflictDoUpdate({
          target: schema.publicIntakeRateLimits.key,
          set: {
            count: sql`CASE WHEN ${schema.publicIntakeRateLimits.windowEndsAt} <= now() THEN 1 ELSE LEAST(${schema.publicIntakeRateLimits.count} + 1, 6) END`,
            windowEndsAt: sql`CASE WHEN ${schema.publicIntakeRateLimits.windowEndsAt} <= now() THEN now() + (60000 * interval '1 millisecond') ELSE ${schema.publicIntakeRateLimits.windowEndsAt} END`,
          },
        })
        .returning({
          count: schema.publicIntakeRateLimits.count,
        });

    await expect(incrementBucket()).resolves.toEqual([{ count: 1 }]);
    await expect(incrementBucket()).resolves.toEqual([{ count: 2 }]);
  });

  it("rejects an AI run for a ticket owned by another tenant", async () => {
    await expect(
      db.insert(schema.ticketAiRuns).values({
        tenantId: tenantBId,
        ticketId: ticketAId,
        status: "pending",
      }),
    ).rejects.toThrow();
  });

  it("rejects a reply for a ticket owned by another tenant", async () => {
    await expect(
      db.insert(schema.replies).values({
        tenantId: tenantBId,
        ticketId: ticketAId,
        authorUserId: userBId,
        body: "Cross-tenant reply",
        status: "draft",
      }),
    ).rejects.toThrow();
  });

  it("rejects an activity event authored by a member of another tenant", async () => {
    await expect(
      db.insert(schema.activityEvents).values({
        tenantId: tenantAId,
        ticketId: ticketAId,
        actorUserId: userBId,
        eventType: "ticket.status_changed",
        details: { status: "in_progress" },
      }),
    ).rejects.toThrow();
  });

  it("rejects an outbox event associated with another tenant's ticket", async () => {
    await expect(
      db.insert(schema.outboxEvents).values({
        tenantId: tenantBId,
        ticketId: ticketAId,
        eventType: "ticket.created",
        payload: { ticketId: ticketAId },
        status: "pending",
      }),
    ).rejects.toThrow();
  });

  it("persists failed AI attempts and manual-triage state", async () => {
    await db.insert(schema.ticketAiRuns).values({
      tenantId: tenantAId,
      ticketId: ticketAId,
      status: "failed",
      attempts: 3,
      providerMetadata: { failureCode: "InvalidAiTriageResultError" },
    });
    await db
      .update(schema.tickets)
      .set({ needsManualTriage: true })
      .where(
        and(
          eq(schema.tickets.tenantId, tenantAId),
          eq(schema.tickets.id, ticketAId),
        ),
      );

    const [ticket] = await db
      .select({
        needsManualTriage: schema.tickets.needsManualTriage,
      })
      .from(schema.tickets)
      .where(
        and(
          eq(schema.tickets.tenantId, tenantAId),
          eq(schema.tickets.id, ticketAId),
        ),
      );
    const [aiRun] = await db
      .select({
        status: schema.ticketAiRuns.status,
        attempts: schema.ticketAiRuns.attempts,
      })
      .from(schema.ticketAiRuns)
      .where(
        and(
          eq(schema.ticketAiRuns.tenantId, tenantAId),
          eq(schema.ticketAiRuns.ticketId, ticketAId),
        ),
      );

    expect(ticket?.needsManualTriage).toBe(true);
    expect(aiRun).toEqual({ status: "failed", attempts: 3 });
  });

  it("allows a tenant A member to act on tenant A's ticket", async () => {
    await expect(
      db.insert(schema.replies).values({
        tenantId: tenantAId,
        ticketId: ticketAId,
        authorUserId: userAId,
        body: "Approved tenant A response",
        status: "draft",
      }),
    ).resolves.toBeDefined();

    const rows = await db
      .select()
      .from(schema.replies)
      .where(
        and(
          eq(schema.replies.tenantId, tenantAId),
          eq(schema.replies.ticketId, ticketAId),
        ),
      );

    expect(rows).toHaveLength(1);
  });
});
