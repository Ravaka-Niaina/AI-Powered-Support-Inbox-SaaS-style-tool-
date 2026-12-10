import { z } from "zod";

import type {
  TicketTriageProvider,
} from "@/features/ai-triage/application/triage-ticket";
import { triageTicket } from "@/features/ai-triage/application/triage-ticket";
import {
  claimTicketCreatedEvent,
  completeTicketTriage,
  loadTicketForTriage,
  recordTicketTriageFailure,
} from "@/worker/outbox-repository";

const ticketCreatedPayloadSchema = z.strictObject({
  ticketId: z.string().uuid(),
});

export type TicketWorkerConfig = {
  maxAttempts: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  leaseMs: number;
};
type WorkerEnvironment = Readonly<Record<string, string | undefined>>;

export const defaultTicketWorkerConfig: TicketWorkerConfig = {
  maxAttempts: 3,
  retryBaseDelayMs: 1000,
  retryMaxDelayMs: 60_000,
  leaseMs: 120_000,
};

export function retryDelayMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
): number {
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new RangeError("Attempt number must be a positive integer.");
  }
  if (
    !Number.isInteger(baseDelayMs) ||
    baseDelayMs < 0 ||
    !Number.isInteger(maxDelayMs) ||
    maxDelayMs < 0
  ) {
    throw new RangeError("Retry delays must be non-negative integers.");
  }

  return Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
}

export function loadTicketWorkerConfig(
  environment: WorkerEnvironment = process.env,
): TicketWorkerConfig {
  const maxRetries = readBoundedInteger(environment.AI_MAX_RETRIES, 2, 0, 10);
  return {
    maxAttempts: maxRetries + 1,
    retryBaseDelayMs: readBoundedInteger(
      environment.AI_RETRY_BASE_DELAY_MS,
      1000,
      0,
      300_000,
    ),
    retryMaxDelayMs: readBoundedInteger(
      environment.AI_RETRY_MAX_DELAY_MS,
      60_000,
      0,
      3_600_000,
    ),
    leaseMs: readBoundedInteger(
      environment.OUTBOX_LEASE_MS,
      120_000,
      1000,
      3_600_000,
    ),
  };
}

export async function processNextTicketCreatedEvent(
  provider: TicketTriageProvider,
  config: TicketWorkerConfig = defaultTicketWorkerConfig,
): Promise<boolean> {
  const claim = await claimTicketCreatedEvent(
    config.maxAttempts,
    config.leaseMs,
  );
  if (claim.kind === "empty") return false;
  if (claim.kind === "exhausted") return true;

  const { event } = claim;
  try {
    const payload = ticketCreatedPayloadSchema.safeParse(event.payload);
    if (
      !payload.success ||
      !event.ticketId ||
      payload.data.ticketId !== event.ticketId
    ) {
      throw new Error("Invalid ticket.created outbox payload.");
    }

    const ticket = await loadTicketForTriage(event.tenantId, event.ticketId);
    if (!ticket) {
      throw new Error("Outbox event references a missing ticket.");
    }

    const triage = await triageTicket(ticket, provider);
    await completeTicketTriage(
      event,
      event.ticketId,
      triage.result,
      triage.model,
      triage.providerResponseId,
    );
  } catch (error) {
    const failureCode =
      error instanceof Error ? error.name.slice(0, 100) : "UnknownError";
    await recordTicketTriageFailure(
      event,
      failureCode,
      config.maxAttempts,
      retryDelayMs(
        event.attempts,
        config.retryBaseDelayMs,
        config.retryMaxDelayMs,
      ),
    );
    console.error("Ticket AI triage attempt failed.", {
      eventId: event.id,
      attempts: event.attempts,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }

  return true;
}

function readBoundedInteger(
  value: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined || value.trim() === "") return fallback;

  const parsed = Number(value);
  if (
    !Number.isInteger(parsed) ||
    parsed < minimum ||
    parsed > maximum
  ) {
    throw new Error(
      `Worker configuration must be an integer between ${minimum} and ${maximum}.`,
    );
  }
  return parsed;
}
