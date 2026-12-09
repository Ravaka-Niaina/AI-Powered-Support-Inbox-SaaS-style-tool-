import "server-only";

import { submitTicket, type SubmitTicketResult } from "@/features/tickets/application/submit-ticket";
import type { PublicTicketInput } from "@/features/tickets/schemas";

export async function createTicket(
  input: PublicTicketInput,
  idempotencyKey?: string,
): Promise<SubmitTicketResult> {
  return submitTicket(input, idempotencyKey);
}

export { submitTicket };
