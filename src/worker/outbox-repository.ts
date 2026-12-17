import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  lte,
  or,
  sql,
} from "drizzle-orm";

import type { AiTriageResult } from "@/features/ai-triage/schemas";
import { enqueueHighPriorityDigest } from "@/features/notifications/application/enqueue-high-priority-digest";
import { db } from "@/server/db";
import {
  activityEvents,
  outboxEvents,
  ticketAiRuns,
  tickets,
} from "@/server/db/schema";

export type ClaimedTicketEvent = {
  id: string;
  tenantId: string;
  ticketId: string | null;
  payload: unknown;
  attempts: number;
};

export type OutboxClaim =
  | { kind: "empty" }
  | { kind: "claimed"; event: ClaimedTicketEvent }
  | { kind: "exhausted" };

export type TicketForTriage = {
  customerName: string;
  subject: string;
  body: string;
};

const TRIAGE_EVENT_TYPE = "ticket.created";

export async function claimTicketCreatedEvent(
  maxAttempts: number,
  leaseMs: number,
  now = new Date(),
): Promise<OutboxClaim> {
  return db.transaction(async (tx) => {
    const [event] = await tx
      .select({
        id: outboxEvents.id,
        tenantId: outboxEvents.tenantId,
        ticketId: outboxEvents.ticketId,
        payload: outboxEvents.payload,
        attempts: outboxEvents.attempts,
      })
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.eventType, TRIAGE_EVENT_TYPE),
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

    const claimedEvent: ClaimedTicketEvent = {
      ...event,
      payload: event.payload,
      attempts: event.attempts,
    };

    if (event.attempts >= maxAttempts) {
      await finalizeManualTriage(
        tx,
        claimedEvent,
        "Worker lease expired after the retry limit was reached.",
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

    return {
      kind: "claimed",
      event: { ...claimedEvent, attempts },
    };
  });
}

export async function loadTicketForTriage(
  tenantId: string,
  ticketId: string,
): Promise<TicketForTriage | undefined> {
  const [ticket] = await db
    .select({
      customerName: tickets.customerName,
      subject: tickets.subject,
      body: tickets.body,
    })
    .from(tickets)
    .where(and(eq(tickets.tenantId, tenantId), eq(tickets.id, ticketId)))
    .limit(1);

  return ticket;
}

export async function completeTicketTriage(
  event: ClaimedTicketEvent,
  ticketId: string,
  result: AiTriageResult,
  model: string,
  providerResponseId: string | undefined,
): Promise<void> {
  await db.transaction(async (tx) => {
    const ownsLease = await lockClaimedEvent(tx, event);
    if (!ownsLease) return;

    const [pendingRun] = await tx
      .select({ id: ticketAiRuns.id })
      .from(ticketAiRuns)
      .where(
        and(
          eq(ticketAiRuns.tenantId, event.tenantId),
          eq(ticketAiRuns.ticketId, ticketId),
          eq(ticketAiRuns.status, "pending"),
        ),
      )
      .orderBy(desc(ticketAiRuns.createdAt))
      .limit(1);

    const runValues = {
      status: "completed" as const,
      category: result.category,
      priority: result.priority,
      summary: result.summary,
      draftReply: result.draftReply,
      confidence: String(result.confidence),
      model,
      attempts: event.attempts,
      providerMetadata: providerResponseId ? { providerResponseId } : null,
    };
    if (pendingRun) {
      await tx
        .update(ticketAiRuns)
        .set(runValues)
        .where(eq(ticketAiRuns.id, pendingRun.id));
    } else {
      await tx.insert(ticketAiRuns).values({
        tenantId: event.tenantId,
        ticketId,
        ...runValues,
      });
    }

    await tx
      .update(tickets)
      .set({
        category: result.category,
        priority: result.priority,
        needsManualTriage: false,
        updatedAt: new Date(),
      })
      .where(and(eq(tickets.tenantId, event.tenantId), eq(tickets.id, ticketId)));
    await tx
      .update(outboxEvents)
      .set({ status: "completed", lastError: null })
      .where(eq(outboxEvents.id, event.id));
    await tx.insert(activityEvents).values({
      tenantId: event.tenantId,
      ticketId,
      actorUserId: null,
      eventType: "ticket.ai_triaged",
      details: {
        category: result.category,
        priority: result.priority,
        confidence: result.confidence,
        attempts: event.attempts,
      },
    });
    if (result.priority === "high" || result.priority === "urgent") {
      await enqueueHighPriorityDigest(
        tx,
        event.tenantId,
        ticketId,
        result.priority,
      );
    }
  });
}

export async function recordTicketTriageFailure(
  event: ClaimedTicketEvent,
  failureCode: string,
  maxAttempts: number,
  retryDelayMs: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    const ownsLease = await lockClaimedEvent(tx, event);
    if (!ownsLease) return;

    if (event.attempts < maxAttempts) {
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

    await finalizeManualTriage(tx, event, failureCode);
  });
}

async function finalizeManualTriage(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  event: ClaimedTicketEvent,
  failureCode: string,
): Promise<void> {
  await tx
    .update(outboxEvents)
    .set({ status: "failed", lastError: failureCode })
    .where(eq(outboxEvents.id, event.id));

  if (!event.ticketId) return;

  const [pendingRun] = await tx
    .select({ id: ticketAiRuns.id })
    .from(ticketAiRuns)
    .where(
      and(
        eq(ticketAiRuns.tenantId, event.tenantId),
        eq(ticketAiRuns.ticketId, event.ticketId),
        eq(ticketAiRuns.status, "pending"),
      ),
    )
    .orderBy(desc(ticketAiRuns.createdAt))
    .limit(1);

  const failedRunValues = {
    status: "failed" as const,
    attempts: event.attempts,
    model: null,
    providerMetadata: { failureCode },
  };
  if (pendingRun) {
    await tx
      .update(ticketAiRuns)
      .set(failedRunValues)
      .where(eq(ticketAiRuns.id, pendingRun.id));
  } else {
    await tx.insert(ticketAiRuns).values({
      tenantId: event.tenantId,
      ticketId: event.ticketId,
      ...failedRunValues,
    });
  }

  await tx
    .update(tickets)
    .set({ needsManualTriage: true, updatedAt: new Date() })
    .where(
      and(
        eq(tickets.tenantId, event.tenantId),
        eq(tickets.id, event.ticketId),
      ),
    );
  await tx.insert(activityEvents).values({
    tenantId: event.tenantId,
    ticketId: event.ticketId,
    actorUserId: null,
    eventType: "ticket.ai_triage_failed",
    details: { attempts: event.attempts, failureCode },
  });
}

async function lockClaimedEvent(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  event: ClaimedTicketEvent,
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
