import { describe, expect, it, vi } from "vitest";

import {
  createResendEmailProvider,
  EmailDeliveryError,
} from "@/server/integrations/email/provider";

describe("Resend email provider", () => {
  const message = {
    to: "customer@example.com",
    subject: "Re: Support request",
    text: "We are looking into this.",
  };

  it("sends plain-text mail with the configured sender and idempotency key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const provider = createResendEmailProvider(
      { RESEND_API_KEY: "test-key", EMAIL_FROM: "Support <support@example.com>" },
      fetchMock,
    );

    await provider.send(message, "reply-123");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-key",
          "Idempotency-Key": "reply-123",
        }),
        body: JSON.stringify({
          from: "Support <support@example.com>",
          to: ["customer@example.com"],
          subject: "Re: Support request",
          text: "We are looking into this.",
        }),
      }),
    );
  });

  it("fails explicitly when provider configuration is missing", async () => {
    const fetchMock = vi.fn();
    const provider = createResendEmailProvider({}, fetchMock);

    await expect(provider.send(message, "reply-123")).rejects.toMatchObject({
      code: "EmailConfigurationMissing",
      retryable: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not send unsafe headers and classifies provider errors", async () => {
    const fetchMock = vi.fn();
    const provider = createResendEmailProvider(
      { RESEND_API_KEY: "test-key", EMAIL_FROM: "support@example.com" },
      fetchMock,
    );

    await expect(
      provider.send({ ...message, subject: "Bad\r\nBcc: other@example.com" }, "key"),
    ).rejects.toMatchObject({ code: "InvalidEmailMessage", retryable: false });
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429 }));
    const failure = await provider.send(message, "key").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EmailDeliveryError);
    expect(failure).toMatchObject({ retryable: true });
  });

  it("does not retry permanent provider rejection", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 401 }));
    const provider = createResendEmailProvider(
      { RESEND_API_KEY: "test-key", EMAIL_FROM: "support@example.com" },
      fetchMock,
    );

    await expect(provider.send(message, "reply-123")).rejects.toMatchObject({
      code: "EmailProviderHttp401",
      retryable: false,
    });
  });
});
