import "server-only";

import { submitTicket, type SubmitTicketResult } from "@/features/tickets/application/submit-ticket";
import type { TicketCreationInput } from "@/features/tickets/schemas";

export async function createTicket(
  input: TicketCreationInput,
  creatorUserId: string,
  idempotencyKey?: string,
): Promise<SubmitTicketResult> {
  return submitTicket(input, creatorUserId, idempotencyKey);
}

export { submitTicket };
