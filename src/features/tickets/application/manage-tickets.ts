import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";

import {
  ticketDashboardQuerySchema,
  ticketMutationSchema,
} from "@/features/tickets/schemas";
import { enqueueHighPriorityDigest } from "@/features/notifications/application/enqueue-high-priority-digest";
import { db } from "@/server/db";
import {
  activityEvents,
  ticketAiRuns,
  tickets,
  users,
} from "@/server/db/schema";

export type TicketDashboardItem = {
  id: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  body: string;
  status: "new" | "in_progress" | "resolved";
  category: "billing" | "bug" | "feature_request" | "other" | null;
  priority: "low" | "normal" | "high" | "urgent" | null;
  categoryOverride: "billing" | "bug" | "feature_request" | "other" | null;
  priorityOverride: "low" | "normal" | "high" | "urgent" | null;
  needsManualTriage: boolean;
  createdAt: string;
  aiStatus: "pending" | "completed" | "failed" | null;
  aiSummary: string | null;
  aiDraftReply: string | null;
  aiAttempts: number | null;
};

export type ActivityItem = {
  id: string;
  ticketId: string;
  ticketSubject: string;
  customerName: string;
  actorName: string | null;
  eventType: string;
  details: Record<string, unknown>;
  createdAt: string;
};

function dashboardConditions(
  tenantId: string,
  filters: ReturnType<typeof ticketDashboardQuerySchema.parse>,
) {
  const conditions = [eq(tickets.tenantId, tenantId)];
  if (filters.status) conditions.push(eq(tickets.status, filters.status));
  if (filters.priority) {
    conditions.push(
      eq(sql`coalesce(${tickets.priorityOverride}, ${tickets.priority})`, filters.priority),
    );
  }
  if (filters.category === "uncategorized") {
    conditions.push(
      and(isNull(tickets.categoryOverride), isNull(tickets.category))!,
    );
  } else if (filters.category) {
    conditions.push(
      eq(sql`coalesce(${tickets.categoryOverride}, ${tickets.category})`, filters.category),
    );
  }
  if (filters.search) {
    const pattern = `%${filters.search.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(
      or(
        ilike(tickets.customerName, pattern),
        ilike(tickets.customerEmail, pattern),
        ilike(tickets.subject, pattern),
        ilike(tickets.body, pattern),
      )!,
    );
  }
  return and(...conditions);
}

export async function listTickets(
  tenantId: string,
  filters: ReturnType<typeof ticketDashboardQuerySchema.parse>,
) {
  const where = dashboardConditions(tenantId, filters);
  const rows = await db
    .select({
      id: tickets.id,
      customerName: tickets.customerName,
      customerEmail: tickets.customerEmail,
      subject: tickets.subject,
      body: tickets.body,
      status: tickets.status,
      category: tickets.category,
      priority: tickets.priority,
      categoryOverride: tickets.categoryOverride,
      priorityOverride: tickets.priorityOverride,
      needsManualTriage: tickets.needsManualTriage,
      createdAt: tickets.createdAt,
    })
    .from(tickets)
    .where(where)
    .orderBy(
      desc(
        sql`case coalesce(${tickets.priorityOverride}, ${tickets.priority}) when 'urgent' then 4 when 'high' then 3 when 'normal' then 2 else 1 end`,
      ),
      asc(tickets.createdAt),
    )
    .limit(filters.limit + 1)
    .offset(filters.offset);

  const hasMore = rows.length > filters.limit;
  const ticketsPage = hasMore ? rows.slice(0, filters.limit) : rows;
  const ticketIds = ticketsPage.map((ticket) => ticket.id);
  const runs =
    ticketIds.length > 0
      ? await db
          .select({
            ticketId: ticketAiRuns.ticketId,
            status: ticketAiRuns.status,
            summary: ticketAiRuns.summary,
            draftReply: ticketAiRuns.draftReply,
            attempts: ticketAiRuns.attempts,
            createdAt: ticketAiRuns.createdAt,
          })
          .from(ticketAiRuns)
          .where(
            and(
              eq(ticketAiRuns.tenantId, tenantId),
              inArray(ticketAiRuns.ticketId, ticketIds),
            ),
          )
          .orderBy(desc(ticketAiRuns.createdAt), desc(ticketAiRuns.id))
      : [];
  const latestRunByTicket = new Map<string, (typeof runs)[number]>();
  for (const run of runs) {
    if (!latestRunByTicket.has(run.ticketId)) {
      latestRunByTicket.set(run.ticketId, run);
    }
  }
  const [{ value: totalCount }] = await db
    .select({ value: count() })
    .from(tickets)
    .where(where);

  const items: TicketDashboardItem[] = ticketsPage.map((ticket) => {
    const run = latestRunByTicket.get(ticket.id);
    return {
      ...ticket,
      createdAt: ticket.createdAt.toISOString(),
      aiStatus: run?.status ?? null,
      aiSummary: run?.summary ?? null,
      aiDraftReply: run?.draftReply ?? null,
      aiAttempts: run?.attempts ?? null,
    };
  });

  return {
    items,
    totalCount,
    hasMore,
    nextOffset: filters.offset + items.length,
  };
}

export async function updateTicket(
  tenantId: string,
  ticketId: string,
  actorUserId: string,
  input: ReturnType<typeof ticketMutationSchema.parse>,
) {
  const changes = ticketMutationSchema.parse(input);
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        status: tickets.status,
        category: tickets.category,
        priority: tickets.priority,
        categoryOverride: tickets.categoryOverride,
        priorityOverride: tickets.priorityOverride,
      })
      .from(tickets)
      .where(and(eq(tickets.tenantId, tenantId), eq(tickets.id, ticketId)))
      .limit(1)
      .for("update");

    if (!current) return undefined;

    const updates: Partial<typeof tickets.$inferInsert> = {
      updatedAt: new Date(),
    };
    const events: (typeof activityEvents.$inferInsert)[] = [];

    if (changes.status !== undefined && changes.status !== current.status) {
      updates.status = changes.status;
      events.push({
        tenantId,
        ticketId,
        actorUserId,
        eventType: "ticket.status_changed",
        details: { from: current.status, to: changes.status },
      });
    }

    if (
      changes.categoryOverride !== undefined &&
      changes.categoryOverride !== current.categoryOverride
    ) {
      updates.categoryOverride = changes.categoryOverride;
      events.push({
        tenantId,
        ticketId,
        actorUserId,
        eventType: "ticket.category_overridden",
        details: {
          suggested: current.category,
          from: current.categoryOverride,
          to: changes.categoryOverride,
        },
      });
    }

    if (
      changes.priorityOverride !== undefined &&
      changes.priorityOverride !== current.priorityOverride
    ) {
      updates.priorityOverride = changes.priorityOverride;
      events.push({
        tenantId,
        ticketId,
        actorUserId,
        eventType: "ticket.priority_overridden",
        details: {
          suggested: current.priority,
          from: current.priorityOverride,
          to: changes.priorityOverride,
        },
      });
    }

    const previousEffectivePriority =
      current.priorityOverride ?? current.priority;
    const nextEffectivePriority =
      changes.priorityOverride === undefined
        ? previousEffectivePriority
        : changes.priorityOverride ?? current.priority;
    const escalatedPriority =
      nextEffectivePriority === "high" || nextEffectivePriority === "urgent"
        ? nextEffectivePriority
        : undefined;
    const priorityEscalated =
      escalatedPriority !== undefined &&
      (previousEffectivePriority === null ||
        !["high", "urgent"].includes(previousEffectivePriority));

    if (events.length > 0) {
      await tx
        .update(tickets)
        .set(updates)
        .where(and(eq(tickets.tenantId, tenantId), eq(tickets.id, ticketId)));
      await tx.insert(activityEvents).values(events);

      if (priorityEscalated && escalatedPriority) {
        await enqueueHighPriorityDigest(
          tx,
          tenantId,
          ticketId,
          escalatedPriority,
          actorUserId,
        );
      }
    }

    return {
      id: ticketId,
      status: changes.status ?? current.status,
      categoryOverride:
        changes.categoryOverride === undefined
          ? current.categoryOverride
          : changes.categoryOverride,
      priorityOverride:
        changes.priorityOverride === undefined
          ? current.priorityOverride
          : changes.priorityOverride,
    };
  });
}

export async function listActivityEvents(
  tenantId: string,
  ticketId?: string,
): Promise<ActivityItem[]> {
  const conditions = [eq(activityEvents.tenantId, tenantId)];
  if (ticketId) conditions.push(eq(activityEvents.ticketId, ticketId));

  const rows = await db
    .select({
      id: activityEvents.id,
      ticketId: activityEvents.ticketId,
      ticketSubject: tickets.subject,
      customerName: tickets.customerName,
      actorName: users.name,
      eventType: activityEvents.eventType,
      details: activityEvents.details,
      createdAt: activityEvents.createdAt,
    })
    .from(activityEvents)
    .innerJoin(
      tickets,
      and(
        eq(tickets.tenantId, activityEvents.tenantId),
        eq(tickets.id, activityEvents.ticketId),
      ),
    )
    .leftJoin(users, eq(users.id, activityEvents.actorUserId))
    .where(and(...conditions))
    .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
    .limit(100);

  return rows.reverse().map((row) => ({
    ...row,
    details: row.details as Record<string, unknown>,
    createdAt: row.createdAt.toISOString(),
  }));
}
