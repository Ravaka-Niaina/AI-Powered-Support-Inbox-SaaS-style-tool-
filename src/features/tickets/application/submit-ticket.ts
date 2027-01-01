import "server-only";

import { and, eq } from "drizzle-orm";

import {
  publicTicketIdempotencyKeySchema,
  ticketCreationInputSchema,
  type TicketCreationInput,
} from "@/features/tickets/schemas";
import { db } from "@/server/db";
import {
  activityEvents,
  outboxEvents,
  ticketAiRuns,
  tenants,
  ticketIdempotency,
  tickets,
  users,
} from "@/server/db/schema";

export class TicketSubmissionError extends Error {}
export class TenantNotFoundError extends TicketSubmissionError {
  constructor() {
    super("The support workspace could not be found.");
  }
}

export async function resolveTenantId(
  tenantId?: string,
  tenantSlug?: string,
): Promise<string> {
  if (tenantId) {
    const parsed = ticketCreationInputSchema.shape.tenantId.safeParse(tenantId);
    if (!parsed.success) throw new TenantNotFoundError();
    const [tenant] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.id, parsed.data))
      .limit(1);
    if (!tenant) throw new TenantNotFoundError();
    return tenant.id;
  }

  if (tenantSlug) {
    const [tenant] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, tenantSlug.trim()))
      .limit(1);
    if (!tenant) throw new TenantNotFoundError();
    return tenant.id;
  }

  throw new TenantNotFoundError();
}

export type SubmitTicketResult = {
  ticketId: string;
  tenantId: string;
  duplicate: boolean;
};

export async function submitTicket(
  input: TicketCreationInput,
  creatorUserId: string,
  idempotencyKey?: string,
): Promise<SubmitTicketResult> {
  const parsed = ticketCreationInputSchema.parse(input);
  const rawKey = idempotencyKey?.trim() || null;
  const normalizedKey = rawKey
    ? publicTicketIdempotencyKeySchema.parse(rawKey)
    : null;

  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.id, parsed.tenantId))
      .limit(1);

    if (!tenant) {
      throw new TenantNotFoundError();
    }

    if (normalizedKey) {
      const [reservation] = await tx
        .insert(ticketIdempotency)
        .values({
          tenantId: tenant.id,
          key: normalizedKey,
          ticketId: null,
        })
        .onConflictDoNothing({
          target: [ticketIdempotency.tenantId, ticketIdempotency.key],
        })
        .returning({ key: ticketIdempotency.key });

      if (!reservation) {
        const [existing] = await tx
          .select({ ticketId: ticketIdempotency.ticketId })
          .from(ticketIdempotency)
          .where(
            and(
              eq(ticketIdempotency.tenantId, tenant.id),
              eq(ticketIdempotency.key, normalizedKey),
            ),
          )
          .limit(1);

        if (!existing?.ticketId) {
          throw new TicketSubmissionError(
            "The idempotent submission could not be completed.",
          );
        }
        return {
          ticketId: existing.ticketId,
          tenantId: tenant.id,
          duplicate: true,
        };
      }
    }

    const [creator] = await tx
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, creatorUserId))
      .limit(1);

    if (!creator) {
      throw new TicketSubmissionError("The ticket creator could not be found.");
    }

    const [ticket] = await tx
      .insert(tickets)
      .values({
        tenantId: tenant.id,
        createdByUserId: creatorUserId,
        customerName: creator.name,
        customerEmail: creator.email,
        subject: parsed.subject,
        body: parsed.body,
        status: "new",
      })
      .returning({ id: tickets.id });

    await tx.insert(outboxEvents).values({
      tenantId: tenant.id,
      ticketId: ticket.id,
      eventType: "ticket.created",
      payload: { ticketId: ticket.id },
      status: "pending",
    });
    await tx.insert(ticketAiRuns).values({
      tenantId: tenant.id,
      ticketId: ticket.id,
      status: "pending",
    });
    await tx.insert(activityEvents).values({
      tenantId: tenant.id,
      ticketId: ticket.id,
      actorUserId: creatorUserId,
      eventType: "ticket.created",
      details: { source: "agent_portal" },
    });

    if (normalizedKey) {
      await tx
        .update(ticketIdempotency)
        .set({ ticketId: ticket.id })
        .where(
          and(
            eq(ticketIdempotency.tenantId, tenant.id),
            eq(ticketIdempotency.key, normalizedKey),
          ),
        );
    }

    return { ticketId: ticket.id, tenantId: tenant.id, duplicate: false };
  });
}
