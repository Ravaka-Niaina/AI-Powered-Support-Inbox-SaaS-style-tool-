import "server-only";

import { and, desc, eq, or, sql } from "drizzle-orm";

import { db } from "@/server/db";
import { activityEvents, outboxEvents, tickets } from "@/server/db/schema";

export async function retryFailedTicketNotification(
  tenantId: string,
  ticketId: string,
  actorUserId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [ticket] = await tx
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.tenantId, tenantId), eq(tickets.id, ticketId)))
      .limit(1)
      .for("update");
    if (!ticket) return false;

    const [pending] = await tx
      .select({ id: outboxEvents.id })
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.tenantId, tenantId),
          eq(outboxEvents.eventType, "ticket.high_priority_digest"),
          sql`${outboxEvents.payload}->'tickets' @> ${JSON.stringify([{ id: ticketId }])}::jsonb`,
          or(
            eq(outboxEvents.status, "pending"),
            eq(outboxEvents.status, "processing"),
          ),
        ),
      )
      .limit(1);
    if (pending) return false;

    const [event] = await tx
      .select({ id: outboxEvents.id })
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.tenantId, tenantId),
          eq(outboxEvents.eventType, "ticket.high_priority_digest"),
          eq(outboxEvents.status, "failed"),
          sql`${outboxEvents.payload}->'tickets' @> ${JSON.stringify([{ id: ticketId }])}::jsonb`,
        ),
      )
      .orderBy(desc(outboxEvents.createdAt))
      .limit(1)
      .for("update");
    if (!event) return false;

    await tx
      .update(outboxEvents)
      .set({
        status: "pending",
        attempts: 0,
        availableAt: new Date(),
        lastError: null,
      })
      .where(eq(outboxEvents.id, event.id));
    await tx.insert(activityEvents).values({
      tenantId,
      ticketId,
      actorUserId,
      eventType: "ticket.high_priority_notification_retry_queued",
      details: {},
    });
    return true;
  });
}
