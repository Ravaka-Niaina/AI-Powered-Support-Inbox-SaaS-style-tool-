import { beforeEach, describe, expect, it, vi } from "vitest";

import { aiTriageResultSchema } from "@/features/ai-triage/schemas";
import {
  InvalidAiTriageResultError,
  triageTicket,
  type TicketTriageProvider,
} from "@/features/ai-triage/application/triage-ticket";
import {
  createOpenAiTriageProvider,
  OpenAiTriageProvider,
} from "@/features/ai-triage/providers/openai";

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

describe("OpenAiTriageProvider", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends ticket fields as untrusted user data and parses the JSON response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "response-1",
          model: "gpt-test",
          choices: [{ message: { content: JSON.stringify(validOutput) } }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenAiTriageProvider("secret", "gpt-test");

    await expect(provider.generate(ticket)).resolves.toEqual({
      output: validOutput,
      model: "gpt-test",
      providerResponseId: "response-1",
    });

    const [, request] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    const body = JSON.parse(String(request.body));
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toContain("untrusted customer data");
    expect(body.messages[1]).toEqual({
      role: "user",
      content: JSON.stringify(ticket),
    });
    expect(request.signal).toBeDefined();
  });

  it("surfaces provider and malformed-response errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response("", { status: 503 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              choices: [{ message: { content: "{invalid" } }],
            }),
            { status: 200 },
          ),
        ),
    );
    const provider = new OpenAiTriageProvider("secret", "gpt-test");

    await expect(provider.generate(ticket)).rejects.toThrow(
      "status 503",
    );
    await expect(provider.generate(ticket)).rejects.toThrow(
      "malformed JSON",
    );
  });

  it("requires a configured API key", () => {
    expect(() => createOpenAiTriageProvider({})).toThrow(
      "OPENAI_API_KEY must be configured",
    );
  });
});
