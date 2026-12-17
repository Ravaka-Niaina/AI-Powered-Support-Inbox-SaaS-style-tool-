import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const state = {
    selectRows: [] as unknown[][],
    returningRows: [] as unknown[][],
    inserts: [] as Array<{ table: unknown; values: unknown }>,
    updates: [] as Array<{ table: unknown; values: unknown }>,
  };
  const select = vi.fn(() => {
    const rows = state.selectRows.shift() ?? [];
    const query = {
      from: vi.fn(),
      where: vi.fn(),
      limit: vi.fn(),
      for: vi.fn(),
      then: vi.fn(),
    };
    for (const method of [query.from, query.where, query.limit, query.for]) {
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
        onConflictDoNothing: vi.fn(),
        returning: vi.fn(() =>
          Promise.resolve(state.returningRows.shift() ?? []),
        ),
        then: vi.fn(),
      };
      query.onConflictDoNothing.mockReturnValue(query);
      query.then.mockImplementation((resolve, reject) =>
        Promise.resolve(undefined).then(resolve, reject),
      );
      return query;
    },
  }));
  const update = vi.fn((table: unknown) => ({
    set: (values: unknown) => {
      state.updates.push({ table, values });
      return { where: vi.fn().mockResolvedValue(undefined) };
    },
  }));

  return { state, select, insert, update };
});

import { enqueueHighPriorityDigest } from "@/features/notifications/application/enqueue-high-priority-digest";
import {
  activityEvents,
  notificationDigestBuckets,
  outboxEvents,
} from "@/server/db/schema";

const tenantId = "11111111-1111-4111-8111-111111111111";
const otherTenantId = "22222222-2222-4222-8222-222222222222";
const firstTicketId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const secondTicketId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const digestEventId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const windowStart = new Date("2026-05-04T17:00:00.000Z");
const tx = {
  select: dbMocks.select,
  insert: dbMocks.insert,
  update: dbMocks.update,
} as never;

describe("high-priority notification digest enqueueing", () => {
  beforeEach(() => {
    dbMocks.state.selectRows.length = 0;
    dbMocks.state.returningRows.length = 0;
    dbMocks.state.inserts.length = 0;
    dbMocks.state.updates.length = 0;
    vi.clearAllMocks();
  });

  it("groups a workspace's hourly tickets, deduplicates tickets, and preserves urgent priority", async () => {
    const now = new Date("2026-05-04T17:45:00.000Z");
    dbMocks.state.returningRows.push(
      [{ tenantId }],
      [{ id: digestEventId }],
      [],
      [],
      [],
    );

    await enqueueHighPriorityDigest(
      tx,
      tenantId,
      firstTicketId,
      "high",
      "agent-1",
      now,
    );
    expect(dbMocks.state.inserts[1]).toEqual({
      table: outboxEvents,
      values: {
        tenantId,
        eventType: "ticket.high_priority_digest",
        payload: {
          windowStart: windowStart.toISOString(),
          tickets: [{ id: firstTicketId, priority: "high" }],
        },
        availableAt: new Date("2026-05-04T18:00:00.000Z"),
      },
    });

    dbMocks.state.selectRows.push(
      [{ outboxEventId: digestEventId }],
      [{
        id: digestEventId,
        payload: {
          windowStart: windowStart.toISOString(),
          tickets: [{ id: firstTicketId, priority: "high" }],
        },
        status: "pending",
      }],
    );
    await enqueueHighPriorityDigest(
      tx,
      tenantId,
      firstTicketId,
      "urgent",
      "agent-1",
      now,
    );

    dbMocks.state.selectRows.push(
      [{ outboxEventId: digestEventId }],
      [{
        id: digestEventId,
        payload: {
          windowStart: windowStart.toISOString(),
          tickets: [{ id: firstTicketId, priority: "urgent" }],
        },
        status: "pending",
      }],
    );
    await enqueueHighPriorityDigest(
      tx,
      tenantId,
      secondTicketId,
      "high",
      "agent-1",
      now,
    );

    dbMocks.state.selectRows.push(
      [{ outboxEventId: digestEventId }],
      [{
        id: digestEventId,
        payload: {
          windowStart: windowStart.toISOString(),
          tickets: [
            { id: firstTicketId, priority: "urgent" },
            { id: secondTicketId, priority: "high" },
          ],
        },
        status: "pending",
      }],
    );
    await enqueueHighPriorityDigest(
      tx,
      tenantId,
      firstTicketId,
      "high",
      "agent-1",
      now,
    );

    const outboxUpdates = dbMocks.state.updates.filter(
      ({ table }) => table === outboxEvents,
    );
    expect(outboxUpdates).toHaveLength(3);
    expect(outboxUpdates.at(-1)?.values).toEqual({
      payload: {
        windowStart: windowStart.toISOString(),
        tickets: [
          { id: firstTicketId, priority: "urgent" },
          { id: secondTicketId, priority: "high" },
        ],
      },
    });
    expect(
      dbMocks.state.inserts.filter(({ table }) => table === outboxEvents),
    ).toHaveLength(1);
    expect(
      dbMocks.state.inserts.filter(({ table }) => table === activityEvents),
    ).toHaveLength(3);
  });

  it("creates independent buckets for other workspaces and UTC hours", async () => {
    dbMocks.state.returningRows.push(
      [{ tenantId }],
      [{ id: digestEventId }],
      [{ tenantId: otherTenantId }],
      [{ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" }],
      [{ tenantId }],
      [{ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }],
      [],
      [],
      [],
    );

    await enqueueHighPriorityDigest(
      tx,
      tenantId,
      firstTicketId,
      "high",
      null,
      new Date("2026-05-04T17:45:00.000Z"),
    );
    await enqueueHighPriorityDigest(
      tx,
      otherTenantId,
      firstTicketId,
      "high",
      null,
      new Date("2026-05-04T17:45:00.000Z"),
    );
    await enqueueHighPriorityDigest(
      tx,
      tenantId,
      secondTicketId,
      "urgent",
      null,
      new Date("2026-05-04T18:15:00.000Z"),
    );

    expect(
      dbMocks.state.inserts
        .filter(({ table }) => table === notificationDigestBuckets)
        .map(({ values }) => values),
    ).toEqual([
      { tenantId, windowStart },
      { tenantId: otherTenantId, windowStart },
      { tenantId, windowStart: new Date("2026-05-04T18:00:00.000Z") },
    ]);
  });
});
