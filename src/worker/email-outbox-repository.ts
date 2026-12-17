import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";

import { db } from "@/server/db";
import {
  activityEvents,
  memberships,
  outboxEvents,
  replies,
  tenants,
  tickets,
  users,
} from "@/server/db/schema";

const emailEventTypes = ["reply.send", "ticket.high_priority_digest"];
const replyPayloadSchema = z.strictObject({ replyId: z.string().uuid() });
const notificationPayloadSchema = z.strictObject({
  windowStart: z.string().datetime(),
  tickets: z
    .array(
      z.strictObject({
        id: z.string().uuid(),
        priority: z.enum(["high", "urgent"]),
      }),
    )
    .min(1),
});

export type ClaimedEmailEvent = {
  id: string;
  tenantId: string;
  ticketId: string | null;
  eventType: string;
  payload: unknown;
  attempts: number;
};

export type EmailClaim =
  | { kind: "empty" }
  | { kind: "claimed"; event: ClaimedEmailEvent }
  | { kind: "exhausted" };

export type EmailDeliveryMessage = {
  recipients: string[];
  subject: string;
  text: string;
  idempotencyKey: string;
};

export async function claimEmailEvent(
  maxAttempts: number,
  leaseMs: number,
  now = new Date(),
): Promise<EmailClaim> {
  return db.transaction(async (tx) => {
    const [event] = await tx
      .select({
        id: outboxEvents.id,
        tenantId: outboxEvents.tenantId,
        ticketId: outboxEvents.ticketId,
        eventType: outboxEvents.eventType,
        payload: outboxEvents.payload,
        attempts: outboxEvents.attempts,
      })
      .from(outboxEvents)
      .where(
        and(
          inArray(outboxEvents.eventType, emailEventTypes),
          lte(outboxEvents.availableAt, now),
          or(
            eq(outboxEvents.status, "pending"),
            eq(outboxEvents.status, "processing"),
          ),
        ),
      )
      .orderBy(asc(outboxEvents.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });

    if (!event) return { kind: "empty" };

    const claimedEvent: ClaimedEmailEvent = { ...event };
    if (event.attempts >= maxAttempts) {
      await finalizeEmailFailure(
        tx,
        claimedEvent,
        "EmailDeliveryLeaseExpired",
      );
      return { kind: "exhausted" };
    }

    const attempts = event.attempts + 1;
    await tx
      .update(outboxEvents)
      .set({
        status: "processing",
        attempts: sql`${outboxEvents.attempts} + 1`,
        availableAt: new Date(now.getTime() + leaseMs),
      })
      .where(eq(outboxEvents.id, event.id));

    return { kind: "claimed", event: { ...claimedEvent, attempts } };
  });
}

export async function loadEmailDeliveryMessage(
  event: ClaimedEmailEvent,
): Promise<EmailDeliveryMessage> {
  if (event.eventType === "reply.send") {
    if (!event.ticketId) {
      throw new EmailOutboxEventError("Reply event has no ticket.");
    }

    const payload = replyPayloadSchema.safeParse(event.payload);
    if (!payload.success) {
      throw new EmailOutboxEventError("Reply event payload is invalid.");
    }

    const [reply] = await db
      .select({
        body: replies.body,
        status: replies.status,
        customerEmail: tickets.customerEmail,
        subject: tickets.subject,
      })
      .from(replies)
      .innerJoin(
        tickets,
        and(
          eq(tickets.tenantId, replies.tenantId),
          eq(tickets.id, replies.ticketId),
        ),
      )
      .where(
        and(
          eq(replies.tenantId, event.tenantId),
          eq(replies.ticketId, event.ticketId),
          eq(replies.id, payload.data.replyId),
          eq(replies.status, "pending"),
        ),
      )
      .limit(1);

    if (!reply) {
      throw new EmailOutboxEventError("Pending reply was not found.");
    }

    return {
      recipients: [reply.customerEmail],
      subject: `Re: ${reply.subject}`,
      text: reply.body,
      idempotencyKey: `reply-${payload.data.replyId}`,
    };
  }

  if (event.eventType === "ticket.high_priority_digest") {
    const payload = notificationPayloadSchema.safeParse(event.payload);
    if (!payload.success || event.ticketId !== null) {
      throw new EmailOutboxEventError("Notification digest payload is invalid.");
    }

    const [workspace] = await db
      .select({
        workspaceName: tenants.name,
      })
      .from(tenants)
      .where(eq(tenants.id, event.tenantId))
      .limit(1);
    if (!workspace) {
      throw new EmailOutboxEventError("Notification workspace was not found.");
    }

    const digestTickets = await db
      .select({
        id: tickets.id,
        subject: tickets.subject,
        customerName: tickets.customerName,
      })
      .from(tickets)
      .where(
        and(
          eq(tickets.tenantId, event.tenantId),
          inArray(
            tickets.id,
            payload.data.tickets.map(({ id }) => id),
          ),
        ),
      );
    if (digestTickets.length === 0) {
      throw new EmailOutboxEventError(
        "No tickets remain in the high-priority digest.",
      );
    }

    const recipients = await db
      .select({ email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.tenantId, event.tenantId))
      .orderBy(asc(users.email));
    const uniqueRecipients = [...new Set(recipients.map(({ email }) => email))];
    if (uniqueRecipients.length === 0) {
      throw new EmailOutboxEventError(
        "No workspace members are available for notifications.",
      );
    }

    const priorityByTicket = new Map(
      payload.data.tickets.map(({ id, priority }) => [id, priority]),
    );
    const sortedTickets = digestTickets.sort((left, right) => {
      const priorityWeight = (id: string) =>
        priorityByTicket.get(id) === "urgent" ? 1 : 0;
      return priorityWeight(right.id) - priorityWeight(left.id);
    });
    return {
      recipients: uniqueRecipients,
      subject: `High-priority support ticket digest - ${workspace.workspaceName}`,
      text: [
        `High and urgent tickets for ${workspace.workspaceName}:`,
        "",
        ...sortedTickets.map((ticket) => {
          const priority = priorityByTicket.get(ticket.id) ?? "high";
          return `- ${priority.toUpperCase()} · ${ticket.subject} — ${ticket.customerName} (ticket ${ticket.id})`;
        }),
        "",
        "Open the Support Inbox workspace to review these tickets.",
      ].join("\n"),
      idempotencyKey: `notification-${event.id}`,
    };
  }

  throw new EmailOutboxEventError("Unsupported email event type.");
}

export async function completeEmailEvent(
  event: ClaimedEmailEvent,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await lockClaimedEmailEvent(tx, event))) return;

    await tx
      .update(outboxEvents)
      .set({ status: "completed", lastError: null })
      .where(eq(outboxEvents.id, event.id));

    if (event.eventType === "reply.send") {
      if (!event.ticketId) {
        throw new EmailOutboxEventError("Reply event has no ticket.");
      }
      const payload = replyPayloadSchema.parse(event.payload);
      await tx
        .update(replies)
        .set({ status: "sent", sentAt: new Date() })
        .where(
          and(
            eq(replies.tenantId, event.tenantId),
            eq(replies.id, payload.replyId),
            eq(replies.status, "pending"),
          ),
        );
      await tx.insert(activityEvents).values({
        tenantId: event.tenantId,
        ticketId: event.ticketId,
        actorUserId: null,
        eventType: "reply.sent",
        details: { attempts: event.attempts },
      });
      return;
    }

    const payload = notificationPayloadSchema.safeParse(event.payload);
    if (!payload.success) {
      throw new EmailOutboxEventError("Notification digest payload is invalid.");
    }
    const includedTickets = await tx
      .select({ id: tickets.id })
      .from(tickets)
      .where(
        and(
          eq(tickets.tenantId, event.tenantId),
          inArray(
            tickets.id,
            payload.data.tickets.map(({ id }) => id),
          ),
        ),
      );
    if (includedTickets.length > 0) {
      const priorityByTicket = new Map(
        payload.data.tickets.map(({ id, priority }) => [id, priority]),
      );
      await tx.insert(activityEvents).values(
        includedTickets.map(({ id }) => ({
          tenantId: event.tenantId,
          ticketId: id,
          actorUserId: null,
          eventType: "ticket.high_priority_notification_sent",
          details: {
            attempts: event.attempts,
            priority: priorityByTicket.get(id) ?? "high",
            digestWindowStart: payload.data.windowStart,
          },
        })),
      );
    }
  });
}

export async function failOrRetryEmailEvent(
  event: ClaimedEmailEvent,
  failureCode: string,
  retryable: boolean,
  maxAttempts: number,
  retryDelayMs: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await lockClaimedEmailEvent(tx, event))) return;

    if (retryable && event.attempts < maxAttempts) {
      await tx
        .update(outboxEvents)
        .set({
          status: "pending",
          availableAt: new Date(Date.now() + retryDelayMs),
          lastError: failureCode,
        })
        .where(eq(outboxEvents.id, event.id));
      return;
    }

    await finalizeEmailFailure(tx, event, failureCode);
  });
}

export class EmailOutboxEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailOutboxEventError";
  }
}

async function finalizeEmailFailure(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  event: ClaimedEmailEvent,
  failureCode: string,
): Promise<void> {
  await tx
    .update(outboxEvents)
    .set({ status: "failed", lastError: failureCode })
    .where(eq(outboxEvents.id, event.id));

  if (event.ticketId && event.eventType === "reply.send") {
    const payload = replyPayloadSchema.safeParse(event.payload);
    if (payload.success) {
      await tx
        .update(replies)
        .set({ status: "failed" })
        .where(
          and(
            eq(replies.tenantId, event.tenantId),
            eq(replies.id, payload.data.replyId),
            eq(replies.status, "pending"),
          ),
        );
    }
  }

  if (event.eventType === "reply.send" && event.ticketId) {
    await tx.insert(activityEvents).values({
      tenantId: event.tenantId,
      ticketId: event.ticketId,
      actorUserId: null,
      eventType: "reply.delivery_failed",
      details: { attempts: event.attempts, failureCode },
    });
  } else if (event.eventType === "ticket.high_priority_digest") {
    const payload = notificationPayloadSchema.safeParse(event.payload);
    if (payload.success) {
      const includedTickets = await tx
        .select({ id: tickets.id })
        .from(tickets)
        .where(
          and(
            eq(tickets.tenantId, event.tenantId),
            inArray(
              tickets.id,
              payload.data.tickets.map(({ id }) => id),
            ),
          ),
        );
      if (includedTickets.length > 0) {
        await tx.insert(activityEvents).values(
          includedTickets.map(({ id }) => ({
            tenantId: event.tenantId,
            ticketId: id,
            actorUserId: null,
            eventType: "ticket.high_priority_notification_failed",
            details: { attempts: event.attempts, failureCode },
          })),
        );
      }
    }
  }
}

async function lockClaimedEmailEvent(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  event: ClaimedEmailEvent,
): Promise<boolean> {
  const [claimed] = await tx
    .select({ id: outboxEvents.id })
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.id, event.id),
        eq(outboxEvents.status, "processing"),
        eq(outboxEvents.attempts, event.attempts),
      ),
    )
    .for("update");
  return Boolean(claimed);
}
