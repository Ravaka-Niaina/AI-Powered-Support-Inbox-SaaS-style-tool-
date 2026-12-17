import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const state = {
    selectRows: [] as unknown[][],
    inserts: [] as Array<{ table: unknown; values: unknown }>,
    updates: [] as Array<{ table: unknown; values: unknown }>,
  };
  const select = vi.fn(() => {
    const rows = state.selectRows.shift() ?? [];
    const query = {
      from: vi.fn(),
      where: vi.fn(),
      orderBy: vi.fn(),
      limit: vi.fn(),
      for: vi.fn(),
      then: vi.fn(),
    };
    for (const method of [
      query.from,
      query.where,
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
  const update = vi.fn((table: unknown) => ({
    set: (values: unknown) => {
      state.updates.push({ table, values });
      return { where: vi.fn().mockResolvedValue(undefined) };
    },
  }));
  const insert = vi.fn((table: unknown) => ({
    values: (values: unknown) => {
      state.inserts.push({ table, values });
      return Promise.resolve();
    },
  }));
  const transaction = vi.fn(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ select, update, insert }),
  );
  return { state, transaction };
});

vi.mock("@/server/db", () => ({
  db: { transaction: dbMocks.transaction },
}));

import { retryFailedTicketNotification } from "@/features/notifications/application/manage-notifications";
import { activityEvents, outboxEvents } from "@/server/db/schema";

const tenantId = "11111111-1111-4111-8111-111111111111";
const ticketId = "22222222-2222-4222-8222-222222222222";

describe("high-priority notification retry", () => {
  beforeEach(() => {
    dbMocks.state.selectRows.length = 0;
    dbMocks.state.inserts.length = 0;
    dbMocks.state.updates.length = 0;
    vi.clearAllMocks();
  });

  it("requeues only a failed notification and records the retry", async () => {
    dbMocks.state.selectRows.push(
      [{ id: ticketId }],
      [],
      [{ id: "failed-event" }],
    );

    await expect(
      retryFailedTicketNotification(tenantId, ticketId, "agent-1"),
    ).resolves.toBe(true);

    expect(dbMocks.state.updates).toContainEqual({
      table: outboxEvents,
      values: expect.objectContaining({
        status: "pending",
        attempts: 0,
        lastError: null,
      }),
    });
    expect(dbMocks.state.inserts).toContainEqual({
      table: activityEvents,
      values: expect.objectContaining({
        eventType: "ticket.high_priority_notification_retry_queued",
      }),
    });
  });

  it("does not create a retry when no failed notification exists", async () => {
    dbMocks.state.selectRows.push([{ id: ticketId }], [], []);

    await expect(
      retryFailedTicketNotification(tenantId, ticketId, "agent-1"),
    ).resolves.toBe(false);
    expect(dbMocks.state.updates).toHaveLength(0);
    expect(dbMocks.state.inserts).toHaveLength(0);
  });
});
