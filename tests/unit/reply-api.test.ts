import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => {
  class AuthenticationRequiredError extends Error {}
  class TenantAccessDeniedError extends Error {}
  return {
    AuthenticationRequiredError,
    TenantAccessDeniedError,
    requireTenantMembership: vi.fn(),
  };
});

const replyMocks = vi.hoisted(() => ({
  getTicketReplies: vi.fn(),
  queueTicketReply: vi.fn(),
  retryFailedReply: vi.fn(),
  saveTicketReply: vi.fn(),
}));

vi.mock("@/server/auth/authorization", () => authMocks);
vi.mock("@/features/replies/application/manage-replies", () => replyMocks);

import { GET, POST } from "@/app/api/tickets/[ticketId]/replies/route";
import { requireTenantMembership } from "@/server/auth/authorization";

const tenantId = "11111111-1111-4111-8111-111111111111";
const ticketId = "22222222-2222-4222-8222-222222222222";
const principal = { tenantId, userId: "agent-1", role: "agent" as const };

describe("ticket reply API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireTenantMembership).mockResolvedValue(principal);
  });

  it("requires workspace membership to read reply drafts and delivery history", async () => {
    vi.mocked(requireTenantMembership).mockRejectedValueOnce(
      new authMocks.AuthenticationRequiredError("Sign in required."),
    );

    const response = await GET(
      new Request(`http://localhost/api/tickets/${ticketId}/replies?tenantId=${tenantId}`),
      { params: Promise.resolve({ ticketId }) },
    );

    expect(response.status).toBe(401);
    expect(replyMocks.getTicketReplies).not.toHaveBeenCalled();
  });

  it("validates the reply and queues email only for the explicit send action", async () => {
    replyMocks.queueTicketReply.mockResolvedValue({
      kind: "queued",
      replyId: "33333333-3333-4333-8333-333333333333",
    });

    const response = await POST(
      new Request(`http://localhost/api/tickets/${ticketId}/replies`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          body: "A human-reviewed response.",
          action: "send",
        }),
      }),
      { params: Promise.resolve({ ticketId }) },
    );

    expect(response.status).toBe(202);
    expect(replyMocks.queueTicketReply).toHaveBeenCalledWith(
      tenantId,
      ticketId,
      principal.userId,
      expect.objectContaining({ action: "send" }),
    );
    expect(replyMocks.saveTicketReply).not.toHaveBeenCalled();
  });

  it("rejects reply bodies longer than 10,000 characters", async () => {
    const response = await POST(
      new Request(`http://localhost/api/tickets/${ticketId}/replies`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenantId,
          body: "x".repeat(10_001),
          action: "send",
        }),
      }),
      { params: Promise.resolve({ ticketId }) },
    );

    expect(response.status).toBe(400);
    expect(replyMocks.queueTicketReply).not.toHaveBeenCalled();
    expect(replyMocks.saveTicketReply).not.toHaveBeenCalled();
  });

  it("rejects malformed or empty reply bodies before invoking the workflow", async () => {
    const response = await POST(
      new Request(`http://localhost/api/tickets/${ticketId}/replies`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId, body: " ", action: "send" }),
      }),
      { params: Promise.resolve({ ticketId }) },
    );

    expect(response.status).toBe(400);
    expect(replyMocks.queueTicketReply).not.toHaveBeenCalled();
    expect(replyMocks.saveTicketReply).not.toHaveBeenCalled();
  });
});
