export type TicketWorkerConfig = {
  maxAttempts: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  leaseMs: number;
};

export const defaultTicketWorkerConfig: TicketWorkerConfig = {
  maxAttempts: 3,
  retryBaseDelayMs: 1000,
  retryMaxDelayMs: 60_000,
  leaseMs: 600_000,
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
