import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const forUpdate = vi.fn();
  const limit = vi.fn(() => ({ for: forUpdate }));
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  const updateWhere = vi.fn().mockResolvedValue(undefined);
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set: updateSet }));
  const insertValues = vi.fn().mockResolvedValue(undefined);
  const insert = vi.fn(() => ({ values: insertValues }));
  const transaction = vi.fn(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ select, update, insert }),
  );

  return {
    forUpdate,
    select,
    update,
    updateSet,
    updateWhere,
    insert,
    insertValues,
    transaction,
  };
});
const notificationMocks = vi.hoisted(() => ({
  enqueueHighPriorityDigest: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: { transaction: dbMocks.transaction },
}));
vi.mock("@/features/notifications/application/enqueue-high-priority-digest", () => notificationMocks);

import {
  updateTicket,
} from "@/features/tickets/application/manage-tickets";
import { enqueueHighPriorityDigest } from "@/features/notifications/application/enqueue-high-priority-digest";
import { ticketMutationSchema } from "@/features/tickets/schemas";
import { activityEvents, tickets } from "@/server/db/schema";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const ticketId = "a1b2c3d4-e5f6-4789-8123-a1b2c3d4e5f6";
const actorUserId = "agent-1";
const ticketState = {
  status: "new" as const,
  category: "bug" as const,
  priority: "high" as const,
  categoryOverride: null,
  priorityOverride: null,
};

describe("ticket management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMocks.forUpdate.mockResolvedValue([ticketState]);
    dbMocks.updateWhere.mockResolvedValue(undefined);
    dbMocks.insertValues.mockResolvedValue(undefined);
    dbMocks.transaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          select: dbMocks.select,
          update: dbMocks.update,
          insert: dbMocks.insert,
        }),
    );
  });

  it("validates status and override mutations and rejects empty updates", () => {
    expect(
      ticketMutationSchema.safeParse({
        status: "in_progress",
        categoryOverride: "billing",
        priorityOverride: null,
      }).success,
    ).toBe(true);
    expect(ticketMutationSchema.safeParse({}).success).toBe(false);
    expect(ticketMutationSchema.safeParse({ status: "closed" }).success).toBe(
      false,
    );
    expect(
      ticketMutationSchema.safeParse({ status: "new", unexpected: true }).success,
    ).toBe(false);
  });

  it("saves status and overrides atomically and appends the original suggestions", async () => {
    await expect(
      updateTicket(tenantId, ticketId, actorUserId, {
        status: "in_progress",
        categoryOverride: "billing",
        priorityOverride: "urgent",
      }),
    ).resolves.toEqual({
      id: ticketId,
      status: "in_progress",
      categoryOverride: "billing",
      priorityOverride: "urgent",
    });

    expect(dbMocks.transaction).toHaveBeenCalledOnce();
    expect(dbMocks.update).toHaveBeenCalledWith(tickets);
    expect(dbMocks.updateSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "in_progress",
        categoryOverride: "billing",
        priorityOverride: "urgent",
        updatedAt: expect.any(Date),
      }),
    );
    expect(dbMocks.insert).toHaveBeenCalledWith(activityEvents);
    expect(dbMocks.insertValues).toHaveBeenCalledWith([
      expect.objectContaining({
        tenantId,
        ticketId,
        actorUserId,
        eventType: "ticket.status_changed",
        details: { from: "new", to: "in_progress" },
      }),
      expect.objectContaining({
        tenantId,
        ticketId,
        actorUserId,
        eventType: "ticket.category_overridden",
        details: { suggested: "bug", from: null, to: "billing" },
      }),
      expect.objectContaining({
        tenantId,
        ticketId,
        actorUserId,
        eventType: "ticket.priority_overridden",
        details: { suggested: "high", from: null, to: "urgent" },
      }),
    ]);
  });

  it("does not write an activity event when the requested value is unchanged", async () => {
    await updateTicket(tenantId, ticketId, actorUserId, { status: "new" });

    expect(dbMocks.update).not.toHaveBeenCalled();
    expect(dbMocks.insert).not.toHaveBeenCalled();
  });

  it("queues a high-priority notification when an agent escalates a ticket", async () => {
    dbMocks.forUpdate.mockResolvedValueOnce([
      { ...ticketState, priority: "normal" },
    ]);

    await updateTicket(tenantId, ticketId, actorUserId, {
      priorityOverride: "urgent",
    });

    expect(enqueueHighPriorityDigest).toHaveBeenCalledWith(
      expect.any(Object),
      tenantId,
      ticketId,
      "urgent",
      actorUserId,
    );
  });

  it("does not update or append events for a ticket outside the workspace", async () => {
    dbMocks.forUpdate.mockResolvedValueOnce([]);

    await expect(
      updateTicket(tenantId, ticketId, actorUserId, { status: "resolved" }),
    ).resolves.toBeUndefined();
    expect(dbMocks.update).not.toHaveBeenCalled();
    expect(dbMocks.insert).not.toHaveBeenCalled();
  });
});
