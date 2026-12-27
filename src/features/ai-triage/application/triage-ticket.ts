import type { AiTriageResult } from "@/features/ai-triage/schemas";
import { aiTriageResultSchema, TicketResponse } from "@/features/ai-triage/schemas";

export type TicketForTriage = {
  customerName: string;
  subject: string;
  body: string;
};

export type TicketTriageProvider = {
  generate(ticket: TicketForTriage): Promise<TicketResponse>;
};

export type ValidatedTicketTriage = {
  result: AiTriageResult;
  model: string;
  providerResponseId?: string;
};

export class InvalidAiTriageResultError extends Error {
  constructor() {
    super("The AI provider returned a result that did not match the triage schema.");
    this.name = "InvalidAiTriageResultError";
  }
}

export async function triageTicket(
  ticket: TicketForTriage,
  provider: TicketTriageProvider,
): Promise<ValidatedTicketTriage> {
  const generated = await provider.generate(ticket);
  console.log("Generated triage result:", generated.output);
  const parsed = aiTriageResultSchema.safeParse(generated.output);
  console.log(generated.output, parsed.success, parsed.error?.format());
  if (!parsed.success) {
    throw new InvalidAiTriageResultError();
  }

  return {
    result: parsed.data,
    model: generated.model,
    providerResponseId: generated.providerResponseId,
  };
}
