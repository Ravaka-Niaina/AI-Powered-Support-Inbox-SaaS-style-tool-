import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const state = {
    selectRows: [] as unknown[][],
    insertRows: [] as unknown[][],
    inserts: [] as Array<{ table: unknown; values: unknown }>,
    updates: [] as Array<{ table: unknown; values: unknown }>,
  };

  const select = vi.fn(() => {
    const rows = state.selectRows.shift() ?? [];
    const query = {
      from: vi.fn(),
      where: vi.fn(),
      innerJoin: vi.fn(),
      orderBy: vi.fn(),
      limit: vi.fn(),
      for: vi.fn(),
      then: vi.fn(),
    };
    for (const method of [
      query.from,
      query.where,
      query.innerJoin,
      query.orderBy,
      query.limit,
      query.for,
    ]) {
      method.mockImplementation(() => query);
    }
    query.then.mockImplementation((resolve, reject) =>
      Promise.resolve(rows).then(resolve, reject),
    );
    return query;
  });

  const insert = vi.fn((table: unknown) => ({
    values: (values: unknown) => {
      state.inserts.push({ table, values });
      const query = {
        returning: vi.fn(() =>
          Promise.resolve(state.insertRows.shift() ?? []),
        ),
        then: (resolve: (value: undefined) => unknown) =>
          Promise.resolve(undefined).then(resolve),
      };
      return query;
    },
  }));
  const update = vi.fn((table: unknown) => ({
    set: (values: unknown) => {
      state.updates.push({ table, values });
      return { where: vi.fn().mockResolvedValue(undefined) };
    },
  }));
  const transaction = vi.fn(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ select, insert, update }),
  );

  return { state, select, insert, update, transaction };
});

vi.mock("@/server/db", () => ({
  db: { transaction: dbMocks.transaction },
}));

import {
  queueTicketReply,
  retryFailedReply,
  saveTicketReply,
} from "@/features/replies/application/manage-replies";
import { activityEvents, outboxEvents, replies } from "@/server/db/schema";
import { ticketReplyInputSchema } from "@/features/tickets/schemas";

const tenantId = "11111111-1111-4111-8111-111111111111";
const ticketId = "22222222-2222-4222-8222-222222222222";
const replyId = "33333333-3333-4333-8333-333333333333";
const authorUserId = "agent-1";

describe("agent reply workflow", () => {
  beforeEach(() => {
    dbMocks.state.selectRows.length = 0;
    dbMocks.state.insertRows.length = 0;
    dbMocks.state.inserts.length = 0;
    dbMocks.state.updates.length = 0;
    vi.clearAllMocks();
  });

  it("validates reply bodies and rejects unknown input keys", () => {
    expect(
      ticketReplyInputSchema.safeParse({
        tenantId,
        body: "A reviewed customer response.",
        action: "send",
      }).success,
    ).toBe(true);
    expect(
      ticketReplyInputSchema.safeParse({
        tenantId,
        body: "  ",
        action: "send",
      }).success,
    ).toBe(false);
    expect(
      ticketReplyInputSchema.safeParse({
        tenantId,
        body: "A valid reply.",
        action: "send",
        ticketId,
      }).success,
    ).toBe(false);
  });

  it("does not create a reply when the ticket is outside the tenant", async () => {
    dbMocks.state.selectRows.push([]);

    await expect(
      saveTicketReply(tenantId, ticketId, authorUserId, {
        body: "A customer response.",
      }),
    ).resolves.toEqual({ kind: "not-found" });
    expect(dbMocks.state.inserts).toHaveLength(0);
  });

  it("saves a draft without creating an email job", async () => {
    dbMocks.state.selectRows.push(
      [{ id: ticketId }],
      [{ id: replyId }],
      [{ body: "old draft" }],
    );

    await expect(
      saveTicketReply(tenantId, ticketId, authorUserId, {
        body: "  A reviewed response.  ",
      }),
    ).resolves.toEqual({ kind: "saved", replyId });

    expect(dbMocks.state.updates).toContainEqual({
      table: replies,
      values: { body: "A reviewed response." },
    });
    expect(dbMocks.state.inserts).toEqual([
      {
        table: activityEvents,
        values: {
          tenantId,
          ticketId,
          actorUserId: authorUserId,
          eventType: "reply.draft_saved",
          details: { replyId },
        },
      },
    ]);
  });

  it("requires an explicit send action and atomically queues the reply", async () => {
    dbMocks.state.selectRows.push([{ id: ticketId }], [], []);
    dbMocks.state.insertRows.push([{ id: replyId }]);

    await expect(
      queueTicketReply(tenantId, ticketId, authorUserId, {
        body: "A reviewed response.",
      }),
    ).resolves.toEqual({ kind: "queued", replyId });

    expect(dbMocks.state.inserts).toEqual([
      {
        table: replies,
        values: {
          tenantId,
          ticketId,
          authorUserId,
          body: "A reviewed response.",
          status: "draft",
        },
      },
      {
        table: activityEvents,
        values: {
          tenantId,
          ticketId,
          actorUserId: authorUserId,
          eventType: "reply.draft_saved",
          details: { replyId },
        },
      },
      {
        table: outboxEvents,
        values: {
          tenantId,
          ticketId,
          eventType: "reply.send",
          payload: { replyId },
        },
      },
      {
        table: activityEvents,
        values: {
          tenantId,
          ticketId,
          actorUserId: authorUserId,
          eventType: "reply.send_queued",
          details: { replyId },
        },
      },
    ]);
    expect(dbMocks.state.updates).toContainEqual({
      table: replies,
      values: { status: "pending" },
    });
  });

  it("prevents a second send while a previous reply is pending", async () => {
    dbMocks.state.selectRows.push([{ id: ticketId }], [{ id: replyId }]);

    await expect(
      queueTicketReply(tenantId, ticketId, authorUserId, {
        body: "Another response.",
      }),
    ).resolves.toEqual({ kind: "pending", replyId });
    expect(dbMocks.state.inserts).toHaveLength(0);
  });

  it("requeues a failed reply and records the agent retry", async () => {
    dbMocks.state.selectRows.push(
      [{ id: ticketId }],
      [],
      [{ id: replyId }],
      [{ id: "email-event-1" }],
    );

    await expect(
      retryFailedReply(tenantId, ticketId, replyId, authorUserId),
    ).resolves.toBe(true);

    expect(dbMocks.state.updates).toContainEqual({
      table: outboxEvents,
      values: expect.objectContaining({ status: "pending", attempts: 0 }),
    });
    expect(dbMocks.state.updates).toContainEqual({
      table: replies,
      values: { status: "pending" },
    });
    expect(dbMocks.state.inserts).toContainEqual({
      table: activityEvents,
      values: expect.objectContaining({
        eventType: "reply.send_queued",
        details: { replyId, retry: true },
      }),
    });
  });
});
