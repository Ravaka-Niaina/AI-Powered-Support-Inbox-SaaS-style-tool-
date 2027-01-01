import { beforeEach, describe, expect, it, vi } from "vitest";

const intakeMocks = vi.hoisted(() => ({
  resolveTenantId: vi.fn(),
  submitTicket: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  listTickets: vi.fn(),
  updateTicket: vi.fn(),
  listActivityEvents: vi.fn(),
  requireTenantMembership: vi.fn(),
}));

vi.mock("@/features/tickets/application/submit-ticket", () => {
  class TicketSubmissionError extends Error {}
  class TenantNotFoundError extends TicketSubmissionError {
    constructor() {
      super("The support workspace could not be found.");
    }
  }

  return {
    resolveTenantId: intakeMocks.resolveTenantId,
    submitTicket: intakeMocks.submitTicket,
    TicketSubmissionError,
    TenantNotFoundError,
  };
});

vi.mock("@/features/tickets/application/manage-tickets", () => ({
  listTickets: intakeMocks.listTickets,
  updateTicket: intakeMocks.updateTicket,
  listActivityEvents: intakeMocks.listActivityEvents,
}));

vi.mock("@/server/rate-limit/rate-limit", () => ({
  checkRateLimit: intakeMocks.checkRateLimit,
  getClientIp: intakeMocks.getClientIp,
}));

vi.mock("@/server/db", () => ({ db: {} }));

vi.mock("@/server/auth/authorization", () => {
  class AuthenticationRequiredError extends Error {}
  class TenantAccessDeniedError extends Error {}
  return {
    AuthenticationRequiredError,
    TenantAccessDeniedError,
    requireTenantMembership: intakeMocks.requireTenantMembership,
  };
});

import { POST } from "@/app/api/tickets/route";
import { GET } from "@/app/api/tickets/route";
import { PATCH as PATCH_TICKET } from "@/app/api/tickets/[ticketId]/route";
import { GET as GET_ACTIVITY } from "@/app/api/tickets/activity/route";
import { TenantNotFoundError } from "@/features/tickets/application/submit-ticket";
import { TenantAccessDeniedError } from "@/server/auth/authorization";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const validInput = {
  tenantId,
  subject: "Cannot access my account",
  body: "I am unable to sign in after resetting my password.",
};

function request(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("https://support.example.com/api/tickets", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/tickets", () => {
  beforeEach(() => {
    intakeMocks.resolveTenantId.mockReset().mockResolvedValue(tenantId);
    intakeMocks.submitTicket.mockReset().mockResolvedValue({
      ticketId: "ticket-123",
      tenantId,
      duplicate: false,
    });
    intakeMocks.checkRateLimit.mockReset().mockResolvedValue({
      allowed: true,
      remaining: 4,
      retryAfterSeconds: 600,
    });
    intakeMocks.getClientIp.mockReturnValue("198.51.100.10");
    intakeMocks.listTickets.mockReset().mockResolvedValue({
      items: [],
      totalCount: 0,
      hasMore: false,
      nextOffset: 0,
    });
    intakeMocks.requireTenantMembership.mockReset().mockResolvedValue({
      tenantId,
      userId: "agent-1",
      role: "agent",
    });
    intakeMocks.updateTicket.mockReset().mockResolvedValue({
      id: "a1b2c3d4-e5f6-4789-8123-a1b2c3d4e5f6",
      status: "in_progress",
      categoryOverride: null,
      priorityOverride: null,
    });
    intakeMocks.listActivityEvents.mockReset().mockResolvedValue([]);
  });

  it("authorizes workspace ticket reads and passes valid filters to the query", async () => {
    const response = await GET(
      new Request(
        `https://support.example.com/api/tickets?tenantId=${tenantId}&status=new&category=uncategorized&priority=urgent&search=invoice&limit=10&offset=20`,
      ),
    );

    expect(response.status).toBe(200);
    expect(intakeMocks.requireTenantMembership).toHaveBeenCalledWith(tenantId);
    expect(intakeMocks.listTickets).toHaveBeenCalledWith(tenantId, {
      status: "new",
      category: "uncategorized",
      priority: "urgent",
      search: "invoice",
      limit: 10,
      offset: 20,
    });
  });

  it("rejects invalid filters before querying tickets", async () => {
    const response = await GET(
      new Request(
        `https://support.example.com/api/tickets?tenantId=${tenantId}&status=closed`,
      ),
    );

    expect(response.status).toBe(400);
    expect(intakeMocks.listTickets).not.toHaveBeenCalled();
    expect(intakeMocks.requireTenantMembership).not.toHaveBeenCalled();
  });

  it("persists authorized workflow changes through the ticket mutation endpoint", async () => {
    const ticketId = "a1b2c3d4-e5f6-4789-8123-a1b2c3d4e5f6";
    const response = await PATCH_TICKET(
      new Request(`https://support.example.com/api/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          changes: { status: "in_progress", categoryOverride: "billing" },
        }),
      }),
      { params: Promise.resolve({ ticketId }) },
    );

    expect(response.status).toBe(200);
    expect(intakeMocks.requireTenantMembership).toHaveBeenCalledWith(tenantId);
    expect(intakeMocks.updateTicket).toHaveBeenCalledWith(
      tenantId,
      ticketId,
      "agent-1",
      { status: "in_progress", categoryOverride: "billing" },
    );
  });

  it("does not expose activity to users outside the workspace", async () => {
    intakeMocks.requireTenantMembership.mockRejectedValueOnce(
      new TenantAccessDeniedError(),
    );
    const response = await GET_ACTIVITY(
      new Request(
        `https://support.example.com/api/tickets/activity?tenantId=${tenantId}`,
      ),
    );

    expect(response.status).toBe(403);
    expect(intakeMocks.listActivityEvents).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed JSON", async () => {
    const malformedRequest = new Request(
      "https://support.example.com/api/tickets",
      {
        method: "POST",
        body: "{",
      },
    );
    const jsonSpy = vi.spyOn(malformedRequest, "json");
    const response = await POST(
      malformedRequest,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Request body must be valid JSON.",
    });
    expect(intakeMocks.checkRateLimit).toHaveBeenCalledWith("198.51.100.10");
    expect(intakeMocks.checkRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
      jsonSpy.mock.invocationCallOrder[0],
    );
    expect(intakeMocks.submitTicket).not.toHaveBeenCalled();
  });

  it("returns field errors and does not create an invalid ticket", async () => {
    const response = await POST(
      request({ ...validInput, subject: "Hi" }),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.fieldErrors.subject).toBeDefined();
    expect(intakeMocks.submitTicket).not.toHaveBeenCalled();
  });

  it("creates valid submissions and forwards an idempotency key", async () => {
    const response = await POST(
      request(
        {
          ...validInput,
          customerName: "Impersonated user",
          customerEmail: "impostor@example.com",
        },
        {
          "Idempotency-Key": "request-key-1",
          "x-forwarded-for": "198.51.100.10",
        },
      ),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      ticketId: "ticket-123",
      tenantId,
      duplicate: false,
      message: "Your ticket has been created.",
    });
    expect(intakeMocks.resolveTenantId).toHaveBeenCalledWith(tenantId, undefined);
    expect(intakeMocks.submitTicket).toHaveBeenCalledWith(
      {
        tenantId,
        subject: validInput.subject,
        body: validInput.body,
      },
      "agent-1",
      "request-key-1",
    );
    expect(intakeMocks.checkRateLimit).toHaveBeenCalledWith(
      "198.51.100.10",
    );
    expect(intakeMocks.checkRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
      intakeMocks.resolveTenantId.mock.invocationCallOrder[0],
    );
  });

  it("rejects ticket creation for members outside the workspace", async () => {
    intakeMocks.requireTenantMembership.mockRejectedValueOnce(
      new TenantAccessDeniedError(),
    );

    const response = await POST(request(validInput));

    expect(response.status).toBe(403);
    expect(intakeMocks.submitTicket).not.toHaveBeenCalled();
  });

  it("returns 200 for a repeated idempotent submission", async () => {
    intakeMocks.submitTicket.mockResolvedValueOnce({
      ticketId: "ticket-123",
      tenantId,
      duplicate: true,
    });

    const response = await POST(request(validInput));

    expect(response.status).toBe(200);
    expect((await response.json()).duplicate).toBe(true);
  });

  it("returns 429 after the client exceeds the submission limit", async () => {
    intakeMocks.checkRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 120,
    });
    const response = await POST(request(validInput));

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(intakeMocks.resolveTenantId).not.toHaveBeenCalled();
    expect(intakeMocks.submitTicket).not.toHaveBeenCalled();
  });

  it("returns 404 when the requested workspace is unknown", async () => {
    intakeMocks.resolveTenantId.mockRejectedValueOnce(
      new TenantNotFoundError(),
    );

    const response = await POST(request(validInput));

    expect(response.status).toBe(404);
    expect(intakeMocks.submitTicket).not.toHaveBeenCalled();
  });
});
