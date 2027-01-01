import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  const insertValues = vi.fn((_table: unknown, _values: unknown) => undefined);
  const returning = vi.fn();
  const onConflictDoNothing = vi.fn(() => ({ returning }));
  const insert = vi.fn((table: unknown) => ({
    values: (values: unknown) => {
      insertValues(table, values);
      return { returning, onConflictDoNothing };
    },
    returning,
  }));
  const updateWhere = vi.fn();
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set: updateSet }));
  const transaction = vi.fn();

  return {
    limit,
    select,
    insert,
    insertValues,
    returning,
    onConflictDoNothing,
    updateWhere,
    updateSet,
    update,
    transaction,
  };
});

vi.mock("@/server/db", () => ({
  db: {
    select: dbMocks.select,
    transaction: dbMocks.transaction,
  },
}));

import {
  submitTicket,
  TenantNotFoundError,
} from "@/features/tickets/application/submit-ticket";
import {
  activityEvents,
  outboxEvents,
  ticketAiRuns,
  ticketIdempotency,
  tickets,
} from "@/server/db/schema";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const ticketId = "a1b2c3d4-e5f6-4789-8123-a1b2c3d4e5f6";
const creatorUserId = "agent-1";
const input = {
  tenantId,
  subject: "Cannot access my account",
  body: "I am unable to sign in after resetting my password.",
};

describe("submitTicket", () => {
  beforeEach(() => {
    dbMocks.limit.mockReset();
    dbMocks.insert.mockClear();
    dbMocks.insertValues.mockReset();
    dbMocks.returning
      .mockReset()
      .mockResolvedValueOnce([{ key: "key-123" }])
      .mockResolvedValueOnce([{ id: ticketId }]);
    dbMocks.onConflictDoNothing.mockClear();
    dbMocks.updateWhere.mockClear();
    dbMocks.updateSet.mockClear();
    dbMocks.update.mockClear();
    dbMocks.transaction.mockReset().mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) => callback({
        select: dbMocks.select,
        insert: dbMocks.insert,
        update: dbMocks.update,
      }),
    );
  });

  it("creates the ticket, outbox event, activity event, and idempotency record atomically", async () => {
    dbMocks.limit
      .mockResolvedValueOnce([{ id: tenantId }])
      .mockResolvedValueOnce([{ name: "Ada Lovelace", email: "ada@example.com" }]);

    await expect(submitTicket(input, creatorUserId, " key-123 ")).resolves.toEqual({
      ticketId,
      tenantId,
      duplicate: false,
    });

    expect(dbMocks.transaction).toHaveBeenCalledOnce();
    expect(dbMocks.insertValues.mock.calls).toEqual([
      [
        ticketIdempotency,
        { tenantId, key: "key-123", ticketId: null },
      ],
      [
        tickets,
        {
          tenantId,
          createdByUserId: creatorUserId,
          customerName: "Ada Lovelace",
          customerEmail: "ada@example.com",
          subject: input.subject,
          body: input.body,
          status: "new",
        },
      ],
      [
        outboxEvents,
        {
          tenantId,
          ticketId,
          eventType: "ticket.created",
          payload: { ticketId },
          status: "pending",
        },
      ],
      [
        ticketAiRuns,
        {
          tenantId,
          ticketId,
          status: "pending",
        },
      ],
      [
        activityEvents,
        {
          tenantId,
          ticketId,
          actorUserId: creatorUserId,
          eventType: "ticket.created",
          details: { source: "agent_portal" },
        },
      ],
    ]);
    expect(dbMocks.onConflictDoNothing).toHaveBeenCalledWith({
      target: [ticketIdempotency.tenantId, ticketIdempotency.key],
    });
    expect(dbMocks.updateSet).toHaveBeenCalledWith({ ticketId });
    expect(dbMocks.updateWhere).toHaveBeenCalledOnce();
  });

  it("returns the original ticket when an idempotency key already exists", async () => {
    dbMocks.returning.mockReset().mockResolvedValueOnce([]);
    dbMocks.limit
      .mockResolvedValueOnce([{ id: tenantId }])
      .mockResolvedValueOnce([{ ticketId }]);

    await expect(submitTicket(input, creatorUserId, "key-123")).resolves.toEqual({
      ticketId,
      tenantId,
      duplicate: true,
    });

    expect(dbMocks.insertValues.mock.calls).toEqual([
      [
        ticketIdempotency,
        { tenantId, key: "key-123", ticketId: null },
      ],
    ]);
    expect(dbMocks.update).not.toHaveBeenCalled();
  });

  it("rejects submissions for a workspace that does not exist", async () => {
    dbMocks.limit.mockResolvedValueOnce([]);

    await expect(submitTicket(input, creatorUserId)).rejects.toBeInstanceOf(
      TenantNotFoundError,
    );
    expect(dbMocks.insert).not.toHaveBeenCalled();
  });

  it("validates before opening a database transaction", async () => {
    await expect(
      submitTicket({ ...input, subject: "Hi" }, creatorUserId),
    ).rejects.toThrow();
    expect(dbMocks.transaction).not.toHaveBeenCalled();
  });
});
