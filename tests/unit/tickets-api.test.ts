import { beforeEach, describe, expect, it, vi } from "vitest";

const intakeMocks = vi.hoisted(() => ({
  resolveTenantId: vi.fn(),
  submitTicket: vi.fn(),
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

import { POST } from "@/app/api/tickets/route";
import { TenantNotFoundError } from "@/features/tickets/application/submit-ticket";
import {
  clearRateLimits,
} from "@/server/rate-limit/rate-limit";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const validInput = {
  tenantId,
  customerName: "Ada Lovelace",
  customerEmail: "ada@example.com",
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
    clearRateLimits();
  });

  it("returns 400 for malformed JSON", async () => {
    const response = await POST(
      new Request("https://support.example.com/api/tickets", {
        method: "POST",
        body: "{",
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Request body must be valid JSON.",
    });
    expect(intakeMocks.submitTicket).not.toHaveBeenCalled();
  });

  it("returns field errors and does not create an invalid ticket", async () => {
    const response = await POST(
      request({ ...validInput, customerEmail: "invalid" }),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.fieldErrors.customerEmail).toBeDefined();
    expect(intakeMocks.submitTicket).not.toHaveBeenCalled();
  });

  it("creates valid submissions and forwards an idempotency key", async () => {
    const response = await POST(
      request(validInput, {
        "Idempotency-Key": "request-key-1",
        "x-forwarded-for": "198.51.100.10",
      }),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      ticketId: "ticket-123",
      tenantId,
      duplicate: false,
      message: "Your request has been submitted.",
    });
    expect(intakeMocks.resolveTenantId).toHaveBeenCalledWith(tenantId, undefined);
    expect(intakeMocks.submitTicket).toHaveBeenCalledWith(
      validInput,
      "request-key-1",
    );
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
    const requestFromClient = () =>
      request(validInput, { "x-forwarded-for": "198.51.100.20" });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await POST(requestFromClient())).status).toBe(201);
    }

    const response = await POST(requestFromClient());

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(intakeMocks.submitTicket).toHaveBeenCalledTimes(5);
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
