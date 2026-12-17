import { createHash } from "node:crypto";

import {
  EmailDeliveryError,
  type EmailProvider,
} from "@/server/integrations/email/provider";
import {
  claimEmailEvent,
  completeEmailEvent,
  EmailOutboxEventError,
  failOrRetryEmailEvent,
  loadEmailDeliveryMessage,
} from "@/worker/email-outbox-repository";
import {
  defaultTicketWorkerConfig,
  retryDelayMs,
  type TicketWorkerConfig,
} from "@/worker/retry-policy";

export async function processNextEmailEvent(
  provider: EmailProvider,
  config: TicketWorkerConfig = defaultTicketWorkerConfig,
): Promise<boolean> {
  const claim = await claimEmailEvent(config.maxAttempts, config.leaseMs);
  if (claim.kind === "empty") return false;
  if (claim.kind === "exhausted") return true;

  const { event } = claim;
  try {
    const message = await loadEmailDeliveryMessage(event);
    for (const recipient of message.recipients) {
      const idempotencyKey =
        event.eventType === "reply.send"
          ? message.idempotencyKey
          : `${message.idempotencyKey}-${recipientKey(recipient)}`;
      await provider.send(
        {
          to: recipient,
          subject: message.subject,
          text: message.text,
        },
        idempotencyKey,
      );
    }
    await completeEmailEvent(event);
  } catch (error) {
    const code = errorCode(error);
    const retryable =
      error instanceof EmailDeliveryError
        ? error.retryable
        : !(error instanceof EmailOutboxEventError);
    await failOrRetryEmailEvent(
      event,
      code,
      retryable,
      config.maxAttempts,
      retryDelayMs(
        event.attempts,
        config.retryBaseDelayMs,
        config.retryMaxDelayMs,
      ),
    );
    console.error(error);
    console.error("Email outbox delivery attempt failed.", {
      eventId: event.id,
      eventType: event.eventType,
      attempts: event.attempts,
      errorCode: code,
    });
  }

  return true;
}

function recipientKey(email: string): string {
  return createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 24);
}

function errorCode(error: unknown): string {
  if (error instanceof EmailDeliveryError) return error.code;
  if (error instanceof EmailOutboxEventError) return error.name;
  return error instanceof Error ? error.name.slice(0, 100) : "UnknownError";
}
