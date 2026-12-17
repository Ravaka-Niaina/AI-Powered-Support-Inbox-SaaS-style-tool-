import "server-only";

import {
  and,
  desc,
  eq,
  ne,
  sql,
} from "drizzle-orm";

import { ticketReplyInputSchema } from "@/features/tickets/schemas";
import { db } from "@/server/db";
import {
  activityEvents,
  outboxEvents,
  replies,
  ticketAiRuns,
  tickets,
  users,
} from "@/server/db/schema";

export async function 
getTicketReplies(
  tenantId: string,
  ticketId: string,
  authorUserId: string,
) {
  const [ticket] = await db
    .select({
      customerEmail: tickets.customerEmail,
      subject: tickets.subject,
    })
    .from(tickets)
    .where(and(eq(tickets.tenantId, tenantId), eq(tickets.id, ticketId)))
    .limit(1);

  if (!ticket) return undefined;

  const [latestRun] = await db
    .select({ draftReply: ticketAiRuns.draftReply })
    .from(ticketAiRuns)
    .where(
      and(
        eq(ticketAiRuns.tenantId, tenantId),
        eq(ticketAiRuns.ticketId, ticketId),
        eq(ticketAiRuns.status, "completed"),
      ),
    )
    .orderBy(desc(ticketAiRuns.createdAt), desc(ticketAiRuns.id))
    .limit(1);

  const history = await db
    .select({
      id: replies.id,
      body: replies.body,
      status: replies.status,
      createdAt: replies.createdAt,
      sentAt: replies.sentAt,
      authorUserId: replies.authorUserId,
      authorName: users.name,
    })
    .from(replies)
    .innerJoin(users, eq(users.id, replies.authorUserId))
    .where(and(eq(replies.tenantId, tenantId), eq(replies.ticketId, ticketId)))
    .orderBy(desc(replies.createdAt), desc(replies.id));

  const currentReply =
    history.find((reply) => reply.status === "pending") ??
    history.find(
      (reply) =>
        reply.status === "draft" && reply.authorUserId === authorUserId,
    );
  const pending = history.some((reply) => reply.status === "pending");
  const [notification] = await db
    .select({
      status: outboxEvents.status,
      attempts: outboxEvents.attempts,
    })
    .from(outboxEvents)
    .where(
      and(
        eq(outboxEvents.tenantId, tenantId),
        eq(outboxEvents.eventType, "ticket.high_priority_digest"),
        sql`${outboxEvents.payload}->'tickets' @> ${JSON.stringify([{ id: ticketId }])}::jsonb`,
      ),
    )
    .orderBy(desc(outboxEvents.createdAt), desc(outboxEvents.id))
    .limit(1);

  return {
    customerEmail: ticket.customerEmail,
    subject: ticket.subject,
    aiDraftReply: latestRun?.draftReply ?? null,
    draftBody: currentReply?.body ?? null,
    pending,
    notification: notification
      ? { status: notification.status, attempts: notification.attempts }
      : null,
    replies: history.map(
      ({ authorUserId: _authorUserId, ...reply }) => ({
        ...reply,
        createdAt: reply.createdAt.toISOString(),
        sentAt: reply.sentAt?.toISOString() ?? null,
      }),
    ),
  };
}

export async function saveTicketReply(
  tenantId: string,
  ticketId: string,
  authorUserId: string,
  rawInput: unknown,
) {
  const input = ticketReplyInputSchema.parse({ ...asRecord(rawInput), tenantId, action: "save" });
  return persistTicketReply(tenantId, ticketId, authorUserId, input.body, false);
}

export async function queueTicketReply(
  tenantId: string,
  ticketId: string,
  authorUserId: string,
  rawInput: unknown,
) {
  const input = ticketReplyInputSchema.parse({ ...asRecord(rawInput), tenantId, action: "send" });
  return persistTicketReply(tenantId, ticketId, authorUserId, input.body, true);
}

export async function retryFailedReply(
  tenantId: string,
  ticketId: string,
  replyId: string,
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

    const [inFlight] = await tx
      .select({ id: replies.id })
      .from(replies)
      .where(
        and(
          eq(replies.tenantId, tenantId),
          eq(replies.ticketId, ticketId),
          eq(replies.status, "pending"),
          ne(replies.id, replyId),
        ),
      )
      .limit(1);
    if (inFlight) return false;

    const [failedReply] = await tx
      .select({ id: replies.id })
      .from(replies)
      .where(
        and(
          eq(replies.tenantId, tenantId),
          eq(replies.ticketId, ticketId),
          eq(replies.id, replyId),
          eq(replies.status, "failed"),
        ),
      )
      .limit(1)
      .for("update");
    if (!failedReply) return false;

    const [event] = await tx
      .select({ id: outboxEvents.id })
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.tenantId, tenantId),
          eq(outboxEvents.ticketId, ticketId),
          eq(outboxEvents.eventType, "reply.send"),
          eq(outboxEvents.status, "failed"),
          sql`${outboxEvents.payload}->>'replyId' = ${replyId}`,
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
    await tx
      .update(replies)
      .set({ status: "pending" })
      .where(eq(replies.id, replyId));
    await tx.insert(activityEvents).values({
      tenantId,
      ticketId,
      actorUserId,
      eventType: "reply.send_queued",
      details: { replyId, retry: true },
    });
    return true;
  });
}

async function persistTicketReply(
  tenantId: string,
  ticketId: string,
  authorUserId: string,
  body: string,
  send: boolean,
) {
  return db.transaction(async (tx) => {
    const [ticket] = await tx
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.tenantId, tenantId), eq(tickets.id, ticketId)))
      .limit(1)
      .for("update");

    if (!ticket) return { kind: "not-found" as const };

    if (send) {
      const [inFlight] = await tx
        .select({ id: replies.id })
        .from(replies)
        .where(
          and(
            eq(replies.tenantId, tenantId),
            eq(replies.ticketId, ticketId),
            eq(replies.status, "pending"),
          ),
        )
        .limit(1);
      if (inFlight) return { kind: "pending" as const, replyId: inFlight.id };
    }

    const [existingDraft] = await tx
      .select({ id: replies.id })
      .from(replies)
      .where(
        and(
          eq(replies.tenantId, tenantId),
          eq(replies.ticketId, ticketId),
          eq(replies.authorUserId, authorUserId),
          eq(replies.status, "draft"),
        ),
      )
      .orderBy(desc(replies.createdAt), desc(replies.id))
      .limit(1)
      .for("update");

    let replyId: string;
    let draftChanged = true;
    if (existingDraft) {
      replyId = existingDraft.id;
      const [currentDraft] = await tx
        .select({ body: replies.body })
        .from(replies)
        .where(eq(replies.id, replyId))
        .limit(1);
      draftChanged = currentDraft?.body !== body;
      if (draftChanged) {
        await tx
          .update(replies)
          .set({ body })
          .where(eq(replies.id, replyId));
      }
    } else {
      const [created] = await tx
        .insert(replies)
        .values({
          tenantId,
          ticketId,
          authorUserId,
          body,
          status: "draft",
        })
        .returning({ id: replies.id });
      replyId = created.id;
    }

    if (draftChanged) {
      await tx.insert(activityEvents).values({
        tenantId,
        ticketId,
        actorUserId: authorUserId,
        eventType: "reply.draft_saved",
        details: { replyId },
      });
    }

    if (!send) {
      return { kind: "saved" as const, replyId };
    }

    await tx
      .update(replies)
      .set({ status: "pending" })
      .where(eq(replies.id, replyId));
    await tx.insert(outboxEvents).values({
      tenantId,
      ticketId,
      eventType: "reply.send",
      payload: { replyId },
    });
    await tx.insert(activityEvents).values({
      tenantId,
      ticketId,
      actorUserId: authorUserId,
      eventType: "reply.send_queued",
      details: { replyId },
    });

    return { kind: "queued" as const, replyId };
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}
