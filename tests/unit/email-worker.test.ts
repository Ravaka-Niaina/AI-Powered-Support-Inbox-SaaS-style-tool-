import { beforeEach, describe, expect, it, vi } from "vitest";

const repositoryMocks = vi.hoisted(() => ({
  claimEmailEvent: vi.fn(),
  loadEmailDeliveryMessage: vi.fn(),
  completeEmailEvent: vi.fn(),
  failOrRetryEmailEvent: vi.fn(),
}));

vi.mock("@/worker/email-outbox-repository", () => repositoryMocks);

import { EmailDeliveryError } from "@/server/integrations/email/provider";
import {
  processNextEmailEvent,
} from "@/worker/handlers/process-email-event";

const event = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenantId: "11111111-1111-4111-8111-111111111111",
  ticketId: "22222222-2222-4222-8222-222222222222",
  eventType: "reply.send",
  payload: { replyId: "33333333-3333-4333-8333-333333333333" },
  attempts: 1,
};
const message = {
  recipients: ["customer@example.com"],
  subject: "Re: Help",
  text: "Thanks for your message.",
  idempotencyKey: "reply-33333333-3333-4333-8333-333333333333",
};
const provider = { send: vi.fn().mockResolvedValue(undefined) };

describe("email outbox worker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    repositoryMocks.claimEmailEvent.mockResolvedValue({ kind: "claimed", event });
    repositoryMocks.loadEmailDeliveryMessage.mockResolvedValue(message);
    provider.send.mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("sends a queued reply with a stable idempotency key and records completion", async () => {
    await expect(processNextEmailEvent(provider)).resolves.toBe(true);

    expect(provider.send).toHaveBeenCalledWith(
      {
        to: "customer@example.com",
        subject: "Re: Help",
        text: "Thanks for your message.",
      },
      message.idempotencyKey,
    );
    expect(repositoryMocks.completeEmailEvent).toHaveBeenCalledWith(event);
    expect(repositoryMocks.failOrRetryEmailEvent).not.toHaveBeenCalled();
  });

  it("uses per-recipient idempotency keys for workspace notifications", async () => {
    repositoryMocks.claimEmailEvent.mockResolvedValue({
      kind: "claimed",
      event: { ...event, eventType: "ticket.high_priority_digest", ticketId: null },
    });
    repositoryMocks.loadEmailDeliveryMessage.mockResolvedValue({
      ...message,
      recipients: ["agent-a@example.com", "agent-b@example.com"],
      idempotencyKey: `notification-${event.id}`,
    });

    await processNextEmailEvent(provider);

    expect(provider.send).toHaveBeenCalledTimes(2);
    expect(provider.send.mock.calls[0][1]).not.toBe(provider.send.mock.calls[1][1]);
    expect(repositoryMocks.completeEmailEvent).toHaveBeenCalledOnce();
  });

  it("schedules retryable failures with bounded exponential delay", async () => {
    provider.send.mockRejectedValueOnce(
      new EmailDeliveryError("Temporary failure", "EmailProviderUnavailable", true),
    );

    await processNextEmailEvent(provider);

    expect(repositoryMocks.failOrRetryEmailEvent).toHaveBeenCalledWith(
      event,
      "EmailProviderUnavailable",
      true,
      3,
      1000,
    );
    expect(repositoryMocks.completeEmailEvent).not.toHaveBeenCalled();
  });

  it("does not retry permanent delivery errors", async () => {
    repositoryMocks.loadEmailDeliveryMessage.mockRejectedValueOnce(
      new EmailDeliveryError("Invalid delivery", "InvalidEmailMessage", false),
    );

    await processNextEmailEvent(provider);

    expect(repositoryMocks.failOrRetryEmailEvent).toHaveBeenCalledWith(
      event,
      "InvalidEmailMessage",
      false,
      3,
      1000,
    );
    expect(provider.send).not.toHaveBeenCalled();
  });

  it("returns idle if no email event is available", async () => {
    repositoryMocks.claimEmailEvent.mockResolvedValueOnce({ kind: "empty" });

    await expect(processNextEmailEvent(provider)).resolves.toBe(false);
    expect(provider.send).not.toHaveBeenCalled();
  });
});
