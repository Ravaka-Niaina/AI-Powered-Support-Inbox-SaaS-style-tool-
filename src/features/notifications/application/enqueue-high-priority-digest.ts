import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/server/db";
import {
  activityEvents,
  notificationDigestBuckets,
  outboxEvents,
} from "@/server/db/schema";

const digestPayloadSchema = z.strictObject({
  windowStart: z.string().datetime(),
  tickets: z.array(
    z.strictObject({
      id: z.string().uuid(),
      priority: z.enum(["high", "urgent"]),
    }),
  ),
});
type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function enqueueHighPriorityDigest(
  tx: DatabaseTransaction,
  tenantId: string,
  ticketId: string,
  priority: "high" | "urgent",
  actorUserId: string | null = null,
  now = new Date(),
): Promise<void> {
  const windowStart = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
    ),
  );
  const availableAt = new Date(windowStart.getTime() + 60 * 60 * 1000);
  const [createdBucket] = await tx
    .insert(notificationDigestBuckets)
    .values({ tenantId, windowStart })
    .onConflictDoNothing()
    .returning({ tenantId: notificationDigestBuckets.tenantId });

  let outboxEventId: string;
  let tickets = [{ id: ticketId, priority }];
  let shouldRecordActivity = true;
  if (createdBucket) {
    const [event] = await tx
      .insert(outboxEvents)
      .values({
        tenantId,
        eventType: "ticket.high_priority_digest",
        payload: { windowStart: windowStart.toISOString(), tickets },
        availableAt,
      })
      .returning({ id: outboxEvents.id });
    outboxEventId = event.id;
    await tx
      .update(notificationDigestBuckets)
      .set({ outboxEventId })
      .where(
        and(
          eq(notificationDigestBuckets.tenantId, tenantId),
          eq(notificationDigestBuckets.windowStart, windowStart),
        ),
      );
  } else {
    const [bucket] = await tx
      .select({
        outboxEventId: notificationDigestBuckets.outboxEventId,
      })
      .from(notificationDigestBuckets)
      .where(
        and(
          eq(notificationDigestBuckets.tenantId, tenantId),
          eq(notificationDigestBuckets.windowStart, windowStart),
        ),
      )
      .limit(1)
      .for("update");
    if (!bucket?.outboxEventId) {
      throw new Error("High-priority digest bucket has no outbox event.");
    }

    const [event] = await tx
      .select({
        id: outboxEvents.id,
        payload: outboxEvents.payload,
        status: outboxEvents.status,
      })
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.tenantId, tenantId),
          eq(outboxEvents.id, bucket.outboxEventId),
        ),
      )
      .limit(1)
      .for("update");
    if (!event || event.status !== "pending") {
      throw new Error("High-priority digest is no longer available for updates.");
    }

    const parsedPayload = digestPayloadSchema.safeParse(event.payload);
    if (
      !parsedPayload.success ||
      parsedPayload.data.windowStart !== windowStart.toISOString()
    ) {
      throw new Error("High-priority digest payload is invalid.");
    }

    const existingIndex = parsedPayload.data.tickets.findIndex(
      (entry) => entry.id === ticketId,
    );
    if (existingIndex < 0) {
      tickets = [...parsedPayload.data.tickets, { id: ticketId, priority }];
    } else {
      const currentPriority = parsedPayload.data.tickets[existingIndex].priority;
      shouldRecordActivity =
        currentPriority !== "urgent" && priority === "urgent";
      tickets = parsedPayload.data.tickets.map((entry, index) =>
        index === existingIndex
          ? {
              ...entry,
              priority: entry.priority === "urgent" || priority === "urgent"
                ? "urgent"
                : "high",
            }
          : entry,
      );
    }
    outboxEventId = event.id;
    await tx
      .update(outboxEvents)
      .set({
        payload: {
          windowStart: windowStart.toISOString(),
          tickets,
        },
      })
      .where(eq(outboxEvents.id, outboxEventId));
  }

  if (shouldRecordActivity) {
    await tx.insert(activityEvents).values({
      tenantId,
      ticketId,
      actorUserId,
      eventType: "ticket.high_priority_notification_queued",
      details: { priority, windowStart: windowStart.toISOString() },
    });
  }
}
