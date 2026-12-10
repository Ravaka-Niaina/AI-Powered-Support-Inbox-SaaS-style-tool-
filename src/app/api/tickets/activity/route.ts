import { z } from "zod";

import { listActivityEvents } from "@/features/tickets/application/manage-tickets";
import {
  AuthenticationRequiredError,
  requireTenantMembership,
  TenantAccessDeniedError,
} from "@/server/auth/authorization";

const tenantIdSchema = z.string().uuid();
const ticketIdSchema = z.string().uuid();

export async function GET(request: Request) {
  const url = new URL(request.url);
  const tenantId = tenantIdSchema.safeParse(url.searchParams.get("tenantId"));
  const rawTicketId = url.searchParams.get("ticketId");
  const ticketId =
    rawTicketId === null ? undefined : ticketIdSchema.safeParse(rawTicketId);
  if (!tenantId.success || (ticketId !== undefined && !ticketId.success)) {
    return Response.json({ error: "Invalid activity query." }, { status: 400 });
  }

  try {
    await requireTenantMembership(tenantId.data);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof TenantAccessDeniedError) {
      return Response.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  return Response.json({
    items: await listActivityEvents(tenantId.data, ticketId?.data),
  }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
