import "server-only";

import { config } from "dotenv";
config({path: ".env.local"});

export type OutboundEmail = {
  to: string;
  subject: string;
  text: string;
};

export interface EmailProvider {
  send(message: OutboundEmail, idempotencyKey: string): Promise<void>;
}

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

type EmailEnvironment = Readonly<Record<string, string | undefined>>;

export function createResendEmailProvider(
  environment: EmailEnvironment = process.env,
  fetchImplementation: typeof fetch = fetch,
): EmailProvider {
  return {
    async send(message, idempotencyKey) {
      const apiKey = environment.RESEND_API_KEY?.trim();
      const from = environment.EMAIL_FROM?.trim();
      if (!apiKey || !from) {
        throw new EmailDeliveryError(
          "Email delivery is not configured.",
          "EmailConfigurationMissing",
          false,
        );
      }

      if (
        !isSafeHeaderValue(from) ||
        !isSafeHeaderValue(message.to) ||
        !isSafeHeaderValue(message.subject) ||
        !idempotencyKey ||
        idempotencyKey.length > 256
      ) {
        throw new EmailDeliveryError(
          "The email message contains invalid header values.",
          "InvalidEmailMessage",
          false,
        );
      }

      let response: Response;
      try {
        response = await fetchImplementation("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
          }),
          signal: AbortSignal.timeout(30_000),
        });
        console.log(response);
        console.error(await response.json());
      } catch (error) {
        console.error("Error sending email:", JSON.stringify(error));
        throw new EmailDeliveryError(
          "The email provider could not be reached.",
          "EmailProviderHttp401",
          false,
        );
      }

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        throw new EmailDeliveryError(
          retryable
            ? "The email provider reported a temporary delivery error."
            : "The email provider rejected the message.",
          `EmailProviderHttp${response.status}`,
          retryable,
        );
      }
    },
  };
}

function isSafeHeaderValue(value: string): boolean {
  return value.length > 0 && !/[\r\n]/.test(value);
}
