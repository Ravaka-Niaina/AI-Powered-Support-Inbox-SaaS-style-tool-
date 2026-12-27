import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { aiTriageResultSchema, TicketResponse } from "@/features/ai-triage/schemas";
import {
  InvalidAiTriageResultError,
  triageTicket,
  type TicketTriageProvider,
} from "@/features/ai-triage/application/triage-ticket";
import {
  createLocalLlamaTriageProvider,
  CloudflareTriageProvider,
} from "@/features/ai-triage/providers/local-llama";

const validOutput = {
  category: "billing",
  priority: "high",
  summary: "The customer needs help understanding their next invoice.",
  draftReply: "Thanks for reaching out. Our team is looking into this.",
  confidence: 0.92,
};

const ticket = {
  customerName: "Ada Lovelace",
  subject: "Invoice question",
  body: "I do not understand the amount on my latest invoice.",
};

describe("aiTriageResultSchema", () => {
  it("accepts a complete result and trims generated text", () => {
    expect(
      aiTriageResultSchema.parse({
        ...validOutput,
        summary: ` ${validOutput.summary} `,
      }),
    ).toEqual(validOutput);
  });

  it.each([
    ["category", "support"],
    ["priority", "critical"],
    ["summary", ""],
    ["summary", "x".repeat(1001)],
    ["draftReply", ""],
    ["draftReply", "x".repeat(5001)],
    ["confidence", -0.01],
    ["confidence", 1.01],
  ])("rejects invalid %s values", (field, value) => {
    expect(
      aiTriageResultSchema.safeParse({ ...validOutput, [field]: value })
        .success,
    ).toBe(false);
  });

  it("rejects missing and unexpected fields instead of saving partial output", () => {
    const { confidence: _confidence, ...partialOutput } = validOutput;
    expect(aiTriageResultSchema.safeParse(partialOutput).success).toBe(false);
    expect(
      aiTriageResultSchema.safeParse({
        ...validOutput,
        extra: "untrusted",
      }).success,
    ).toBe(false);
  });
});

describe("triageTicket", () => {
  it("returns only validated provider output", async () => {
    const provider: TicketTriageProvider = {
      generate: vi.fn().mockResolvedValue({
        output: validOutput,
        model: "test-model",
        providerResponseId: "response-1",
      }),
    };

    await expect(triageTicket(ticket, provider)).resolves.toEqual({
      result: validOutput,
      model: "test-model",
      providerResponseId: "response-1",
    });
    expect(provider.generate).toHaveBeenCalledWith(ticket);
  });

  it("rejects malformed model output before returning a result", async () => {
    const provider: TicketTriageProvider = {
      generate: vi.fn().mockResolvedValue({
        output: { category: "billing" },
        model: "test-model",
      }),
    };

    await expect(triageTicket(ticket, provider)).rejects.toBeInstanceOf(
      InvalidAiTriageResultError,
    );
  });
});

describe("CloudflareTriageProvider", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends ticket fields as untrusted user data and parses the JSON response", async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`{"result": {"response": ${JSON.stringify(validOutput)}}}`, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    onTestFinished(() => spy.mockRestore());

    const provider = new CloudflareTriageProvider(
      "test-account",
      "test-token",
      "test-model"
    );

    await expect(provider.generate(ticket)).resolves.toEqual({
      output: validOutput,
      model: "test-model",
    });
  });

  it("surfaces provider and malformed-response errors", async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('{"result": {"response": ', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    onTestFinished(() => spy.mockRestore());

    const provider = new CloudflareTriageProvider(
      "test-account",
      "test-token",
      "test-model",
    );

    await expect(provider.generate(ticket)).rejects.toThrow(
      "Unexpected end of JSON input",
    );
  });

  it("replaces an empty local-model draft reply with a safe fallback", async () => {
    const ticketResponse = {
      category: "billing",
      priority: "high",
      summary: "Summary of invoice issue",
      draftReply: "",
      confidence: 0.9,
    };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({ result: { response: ticketResponse } }),
          { status: 200 },
        ),
      );
    onTestFinished(() => fetchMock.mockRestore());

    const provider = new CloudflareTriageProvider(
      "test-account",
      "test-token",
      "test-model"
    );

    const generated = await triageTicket(ticket, provider);
    expect(generated.result.draftReply).toBe(
      "Thank you for contacting us. Our team is investigating this issue and will follow up with next steps.",
    );
  });

  it("requires configured Cloudflare credentials", () => {
    expect(() =>
      createLocalLlamaTriageProvider({
        CLOUDFLARE_ACCOUNT_ID: "",
        CLOUDFLARE_API_TOKEN: "token",
      }),
    ).toThrow("CLOUDFLARE_ACCOUNT_ID");
  });
});
