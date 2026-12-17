import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const state = { selectRows: [] as unknown[][] };
  const select = vi.fn(() => {
    const rows = state.selectRows.shift() ?? [];
    const query = {
      from: vi.fn(),
      innerJoin: vi.fn(),
      where: vi.fn(),
      orderBy: vi.fn(),
      limit: vi.fn(),
      then: vi.fn(),
    };
    for (const method of [
      query.from,
      query.innerJoin,
      query.where,
      query.orderBy,
      query.limit,
    ]) {
      method.mockImplementation(() => query);
    }
    query.then.mockImplementation((resolve, reject) =>
      Promise.resolve(rows).then(resolve, reject),
    );
    return query;
  });
  return { state, select };
});

vi.mock("@/server/db", () => ({
  db: { select: dbMocks.select },
}));

import {
  EmailOutboxEventError,
  loadEmailDeliveryMessage,
} from "@/worker/email-outbox-repository";

const event = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenantId: "11111111-1111-4111-8111-111111111111",
  ticketId: null,
  eventType: "ticket.high_priority_digest",
  payload: {
    windowStart: "2026-05-04T17:00:00.000Z",
    tickets: [
      {
        id: "22222222-2222-4222-8222-222222222222",
        priority: "high",
      },
      {
        id: "33333333-3333-4333-8333-333333333333",
        priority: "urgent",
      },
    ],
  },
  attempts: 1,
};

describe("email outbox delivery message loading", () => {
  beforeEach(() => {
    dbMocks.state.selectRows.length = 0;
    vi.clearAllMocks();
  });

  it("loads a workspace digest without requiring a single ticket id", async () => {
    dbMocks.state.selectRows.push(
      [{ workspaceName: "Acme Support" }],
      [
        {
          id: "22222222-2222-4222-8222-222222222222",
          subject: "Billing question",
          customerName: "Alex",
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          subject: "Checkout unavailable",
          customerName: "Sam",
        },
      ],
      [
        { email: "agent@example.com" },
        { email: "agent@example.com" },
        { email: "lead@example.com" },
      ],
    );

    await expect(loadEmailDeliveryMessage(event)).resolves.toEqual({
      recipients: ["agent@example.com", "lead@example.com"],
      subject: "High-priority support ticket digest - Acme Support",
      text: [
        "High and urgent tickets for Acme Support:",
        "",
        "- URGENT · Checkout unavailable — Sam (ticket 33333333-3333-4333-8333-333333333333)",
        "- HIGH · Billing question — Alex (ticket 22222222-2222-4222-8222-222222222222)",
        "",
        "Open the Support Inbox workspace to review these tickets.",
      ].join("\n"),
      idempotencyKey: `notification-${event.id}`,
    });
  });

  it("requires a ticket id for a reply email", async () => {
    await expect(
      loadEmailDeliveryMessage({
        ...event,
        eventType: "reply.send",
      }),
    ).rejects.toBeInstanceOf(EmailOutboxEventError);
  });
});
