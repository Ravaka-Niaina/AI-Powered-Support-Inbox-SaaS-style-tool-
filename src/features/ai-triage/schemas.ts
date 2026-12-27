import { z } from "zod";

import { ticketCategory, ticketPriority } from "@/server/db/schema";

export const aiTriageResultSchema = z.strictObject({
  category: z.enum(ticketCategory.enumValues),
  priority: z.enum(ticketPriority.enumValues),
  summary: z.string().trim().min(1).max(1000),
  draftReply: z.string().trim().min(1).max(5000),
  confidence: z.number().min(0).max(1),
});

export type AiTriageResult = z.infer<typeof aiTriageResultSchema>;

export type TicketResponse = { output: AiTriageResult; model: string; providerResponseId?: string };
