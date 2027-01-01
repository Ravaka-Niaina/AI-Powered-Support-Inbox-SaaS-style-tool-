import { beforeEach, describe, expect, it, vi } from "vitest";

const actionMocks = vi.hoisted(() => ({
  resolveTenantId: vi.fn(),
  submitTicket: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  requireTenantMembership: vi.fn(),
}));

vi.mock("@/features/tickets/application/submit-ticket", () => {
  class TenantNotFoundError extends Error {}

  return {
    resolveTenantId: actionMocks.resolveTenantId,
    submitTicket: actionMocks.submitTicket,
    TenantNotFoundError,
  };
});

vi.mock("@/server/rate-limit/rate-limit", () => ({
  checkRateLimit: actionMocks.checkRateLimit,
  getClientIp: actionMocks.getClientIp,
}));

vi.mock("@/server/auth/authorization", () => {
  class AuthenticationRequiredError extends Error {}
  class TenantAccessDeniedError extends Error {}

  return {
    AuthenticationRequiredError,
    TenantAccessDeniedError,
    requireTenantMembership: actionMocks.requireTenantMembership,
  };
});

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({
    "x-forwarded-for": "198.51.100.25",
  })),
}));

import { submitTicketAction } from "@/app/(public)/tickets/new/actions";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const ticketId = "a1b2c3d4-e5f6-4789-8123-a1b2c3d4e5f6";

function validFormData() {
  const formData = new FormData();
  formData.set("tenantSlug", "acme-support");
  formData.set("subject", "Cannot access my account");
  formData.set("body", "I am unable to sign in after resetting my password.");
  return formData;
}

describe("submitTicketAction", () => {
  beforeEach(() => {
    actionMocks.resolveTenantId.mockReset().mockResolvedValue(tenantId);
    actionMocks.submitTicket.mockReset().mockResolvedValue({
      ticketId,
      tenantId,
      duplicate: false,
    });
    actionMocks.checkRateLimit.mockReset().mockResolvedValue({ allowed: true });
    actionMocks.getClientIp.mockReturnValue("198.51.100.25");
    actionMocks.requireTenantMembership.mockReset().mockResolvedValue({
      tenantId,
      userId: "agent-1",
      role: "agent",
    });
  });

  it("returns the success message and ticket reference for the form", async () => {
    const formData = validFormData();
    const getSpy = vi.spyOn(formData, "get");
    const result = await submitTicketAction(
      { status: "idle" },
      formData,
    );

    expect(result).toEqual({
      status: "success",
      ticketId,
      message: "Your ticket has been created.",
    });
    expect(actionMocks.resolveTenantId).toHaveBeenCalledWith(undefined, "acme-support");
    expect(actionMocks.requireTenantMembership).toHaveBeenCalledWith(tenantId);
    expect(actionMocks.submitTicket).toHaveBeenCalledWith(
      {
        tenantId,
        subject: "Cannot access my account",
        body: "I am unable to sign in after resetting my password.",
      },
      "agent-1",
      undefined,
    );
    expect(actionMocks.checkRateLimit).toHaveBeenCalledWith("198.51.100.25");
    expect(actionMocks.checkRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
      actionMocks.resolveTenantId.mock.invocationCallOrder[0],
    );
    expect(actionMocks.checkRateLimit.mock.invocationCallOrder[0]).toBeLessThan(
      getSpy.mock.invocationCallOrder[0],
    );
  });

  it("returns validation errors as visible form state", async () => {
    const formData = validFormData();
    formData.set("subject", "Hi");

    const result = await submitTicketAction(
      { status: "idle" },
      formData,
    );

    expect(result.status).toBe("error");
    expect(result).toMatchObject({
      message: "Please correct the highlighted fields.",
      fieldErrors: ["Subject must be at least 3 characters."],
    });
    expect(actionMocks.submitTicket).not.toHaveBeenCalled();
  });

  it("returns throttling errors without creating a ticket", async () => {
    actionMocks.checkRateLimit.mockResolvedValueOnce({ allowed: false });

    const result = await submitTicketAction(
      { status: "idle" },
      validFormData(),
    );

    expect(result).toMatchObject({
      status: "error",
      message: "Too many submissions. Please try again later.",
    });
    expect(actionMocks.checkRateLimit).toHaveBeenCalledWith("198.51.100.25");
    expect(actionMocks.resolveTenantId).not.toHaveBeenCalled();
    expect(actionMocks.submitTicket).not.toHaveBeenCalled();
  });
});
