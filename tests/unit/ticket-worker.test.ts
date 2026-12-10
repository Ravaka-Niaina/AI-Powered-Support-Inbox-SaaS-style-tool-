import { beforeEach, describe, expect, it, vi } from "vitest";

const repositoryMocks = vi.hoisted(() => ({
  claimTicketCreatedEvent: vi.fn(),
  loadTicketForTriage: vi.fn(),
  completeTicketTriage: vi.fn(),
  recordTicketTriageFailure: vi.fn(),
}));

vi.mock("@/worker/outbox-repository", () => repositoryMocks);

import type { TicketTriageProvider } from "@/features/ai-triage/application/triage-ticket";
import {
  loadTicketWorkerConfig,
  processNextTicketCreatedEvent,
  retryDelayMs,
} from "@/worker/handlers/process-ticket-created";

const event = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  tenantId: "11111111-1111-4111-8111-111111111111",
  ticketId: "22222222-2222-4222-8222-222222222222",
  payload: { ticketId: "22222222-2222-4222-8222-222222222222" },
  attempts: 1,
};
const ticket = {
  customerName: "Ada Lovelace",
  subject: "Invoice question",
  body: "I need help understanding my latest invoice.",
};
const result = {
  category: "billing",
  priority: "normal",
  summary: "The customer is asking about an invoice.",
  draftReply: "Thanks for reaching out. Our team is looking into this.",
  confidence: 0.9,
};
const provider: TicketTriageProvider = {
  generate: vi.fn().mockResolvedValue({
    output: result,
    model: "test-model",
    providerResponseId: "response-1",
  }),
};

describe("ticket outbox worker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    repositoryMocks.claimTicketCreatedEvent.mockResolvedValue({
      kind: "claimed",
      event,
    });
    repositoryMocks.loadTicketForTriage.mockResolvedValue(ticket);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("validates and persists the whole AI result for the claimed tenant ticket", async () => {
    await expect(processNextTicketCreatedEvent(provider)).resolves.toBe(true);

    expect(repositoryMocks.loadTicketForTriage).toHaveBeenCalledWith(
      event.tenantId,
      event.ticketId,
    );
    expect(repositoryMocks.completeTicketTriage).toHaveBeenCalledWith(
      event,
      event.ticketId,
      result,
      "test-model",
      "response-1",
    );
    expect(repositoryMocks.recordTicketTriageFailure).not.toHaveBeenCalled();
  });

  it("retries schema-invalid output using bounded exponential backoff", async () => {
    const invalidProvider: TicketTriageProvider = {
      generate: vi.fn().mockResolvedValue({
        output: { category: "billing" },
        model: "test-model",
      }),
    };

    await expect(
      processNextTicketCreatedEvent(invalidProvider),
    ).resolves.toBe(true);

    expect(repositoryMocks.recordTicketTriageFailure).toHaveBeenCalledWith(
      event,
      "InvalidAiTriageResultError",
      3,
      1000,
    );
    expect(repositoryMocks.completeTicketTriage).not.toHaveBeenCalled();
  });

  it("hands a failed last attempt to the repository for manual triage", async () => {
    repositoryMocks.claimTicketCreatedEvent.mockResolvedValue({
      kind: "claimed",
      event: { ...event, attempts: 3 },
    });
    const unavailableProvider: TicketTriageProvider = {
      generate: vi.fn().mockRejectedValue(new Error("provider unavailable")),
    };

    await processNextTicketCreatedEvent(unavailableProvider);

    expect(repositoryMocks.recordTicketTriageFailure).toHaveBeenCalledWith(
      { ...event, attempts: 3 },
      "Error",
      3,
      4000,
    );
  });

  it("does not call the model for malformed or mismatched outbox payloads", async () => {
    repositoryMocks.claimTicketCreatedEvent.mockResolvedValue({
      kind: "claimed",
      event: { ...event, payload: { ticketId: "not-a-ticket-id" } },
    });

    await processNextTicketCreatedEvent(provider);

    expect(provider.generate).not.toHaveBeenCalled();
    expect(repositoryMocks.recordTicketTriageFailure).toHaveBeenCalledWith(
      expect.objectContaining({ payload: { ticketId: "not-a-ticket-id" } }),
      "Error",
      3,
      1000,
    );
  });

  it("returns idle when no outbox event is available", async () => {
    repositoryMocks.claimTicketCreatedEvent.mockResolvedValue({ kind: "empty" });

    await expect(processNextTicketCreatedEvent(provider)).resolves.toBe(false);
    expect(provider.generate).not.toHaveBeenCalled();
  });
});

describe("ticket worker configuration and backoff", () => {
  it("uses two configurable retries after the initial attempt", () => {
    expect(loadTicketWorkerConfig({})).toEqual({
      maxAttempts: 3,
      retryBaseDelayMs: 1000,
      retryMaxDelayMs: 60_000,
      leaseMs: 120_000,
    });
    expect(
      loadTicketWorkerConfig({
        AI_MAX_RETRIES: "4",
        AI_RETRY_BASE_DELAY_MS: "50",
        AI_RETRY_MAX_DELAY_MS: "500",
        OUTBOX_LEASE_MS: "9000",
      }),
    ).toEqual({
      maxAttempts: 5,
      retryBaseDelayMs: 50,
      retryMaxDelayMs: 500,
      leaseMs: 9000,
    });
  });

  it("rejects out-of-range configuration instead of silently falling back", () => {
    expect(() => loadTicketWorkerConfig({ AI_MAX_RETRIES: "-1" })).toThrow();
    expect(() => loadTicketWorkerConfig({ AI_MAX_RETRIES: "11" })).toThrow();
    expect(() => loadTicketWorkerConfig({ OUTBOX_LEASE_MS: "0" })).toThrow();
  });

  it("uses exponential delays capped at the configured maximum", () => {
    expect(retryDelayMs(1, 1000, 5000)).toBe(1000);
    expect(retryDelayMs(2, 1000, 5000)).toBe(2000);
    expect(retryDelayMs(4, 1000, 5000)).toBe(5000);
    expect(() => retryDelayMs(0, 1000, 5000)).toThrow(RangeError);
  });
});
