import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const state = {
    selectRows: [] as unknown[][],
    updates: [] as Array<{ table: unknown; values: unknown }>,
    inserts: [] as Array<{ table: unknown; values: unknown }>,
    lockOptions: [] as unknown[][],
  };
  const transaction = vi.fn();
  const select = vi.fn(() => {
    const rows = state.selectRows.shift() ?? [];
    const result = Promise.resolve(rows);
    const limitedResult = Object.assign(result, {
      for: vi.fn((...options: unknown[]) => {
        state.lockOptions.push(options);
        return result;
      }),
    });
    return {
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          orderBy: vi.fn(() => ({
            limit: vi.fn(() => limitedResult),
          })),
          for: vi.fn((...options: unknown[]) => {
            state.lockOptions.push(options);
            return result;
          }),
        })),
      })),
    };
  });
  const update = vi.fn((table: unknown) => ({
    set: (values: unknown) => {
      state.updates.push({ table, values });
      return { where: vi.fn() };
    },
  }));
  const insert = vi.fn((table: unknown) => ({
    values: (values: unknown) => {
      state.inserts.push({ table, values });
      return Promise.resolve();
    },
  }));
  const tx = { select, update, insert };

  transaction.mockImplementation(
    (callback: (tx: unknown) => Promise<unknown>) => callback(tx),
  );
  return { state, transaction, select, update, insert };
});

vi.mock("@/server/db", () => ({
  db: { transaction: dbMocks.transaction },
}));

import {
  claimTicketCreatedEvent,
  recordTicketTriageFailure,
} from "@/worker/outbox-repository";
import {
  activityEvents,
  outboxEvents,
  ticketAiRuns,
  tickets,
} from "@/server/db/schema";

const event = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenantId: "11111111-1111-4111-8111-111111111111",
  ticketId: "22222222-2222-4222-8222-222222222222",
  payload: { ticketId: "22222222-2222-4222-8222-222222222222" },
  attempts: 3,
};

describe("outbox repository", () => {
  beforeEach(() => {
    dbMocks.state.selectRows.length = 0;
    dbMocks.state.updates.length = 0;
    dbMocks.state.inserts.length = 0;
    dbMocks.state.lockOptions.length = 0;
    vi.clearAllMocks();
  });

  it("claims due events and increments attempts while setting a lease", async () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    dbMocks.state.selectRows.push([{ ...event, attempts: 0 }]);

    await expect(claimTicketCreatedEvent(3, 10_000, now)).resolves.toEqual({
      kind: "claimed",
      event: { ...event, attempts: 1 },
    });

    expect(dbMocks.state.lockOptions).toContainEqual([
      "update",
      { skipLocked: true },
    ]);
    expect(dbMocks.state.updates).toHaveLength(1);
    expect(dbMocks.state.updates[0]).toMatchObject({
      table: outboxEvents,
      values: {
        status: "processing",
        availableAt: new Date(now.getTime() + 10_000),
      },
    });
  });

  it("requeues attempts below the limit with a retry time and failure code", async () => {
    dbMocks.state.selectRows.push([{ id: event.id }]);
    const retryingEvent = { ...event, attempts: 2 };

    await recordTicketTriageFailure(
      retryingEvent,
      "InvalidAiTriageResultError",
      3,
      2000,
    );

    expect(dbMocks.state.updates).toHaveLength(1);
    expect(dbMocks.state.updates[0]).toMatchObject({
      table: outboxEvents,
      values: {
        status: "pending",
        lastError: "InvalidAiTriageResultError",
      },
    });
    expect(dbMocks.state.inserts).toHaveLength(0);
  });

  it("marks the event and AI run failed and flags its ticket after the limit", async () => {
    dbMocks.state.selectRows.push(
      [{ id: event.id }],
      [{ id: "run-id" }],
    );

    await recordTicketTriageFailure(
      event,
      "InvalidAiTriageResultError",
      3,
      4000,
    );

    expect(dbMocks.state.updates).toEqual(
      expect.arrayContaining([
        {
          table: outboxEvents,
          values: {
            status: "failed",
            lastError: "InvalidAiTriageResultError",
          },
        },
        {
          table: ticketAiRuns,
          values: {
            status: "failed",
            attempts: 3,
            model: null,
            providerMetadata: {
              failureCode: "InvalidAiTriageResultError",
            },
          },
        },
        {
          table: tickets,
          values: expect.objectContaining({ needsManualTriage: true }),
        },
      ]),
    );
    expect(dbMocks.state.inserts).toContainEqual({
      table: activityEvents,
      values: expect.objectContaining({
        eventType: "ticket.ai_triage_failed",
        details: { attempts: 3, failureCode: "InvalidAiTriageResultError" },
      }),
    });
  });

  it("does not finalize an event after its lease was taken by a newer attempt", async () => {
    dbMocks.state.selectRows.push([]);

    await recordTicketTriageFailure(event, "ProviderError", 3, 4000);

    expect(dbMocks.state.updates).toHaveLength(0);
    expect(dbMocks.state.inserts).toHaveLength(0);
  });
});
