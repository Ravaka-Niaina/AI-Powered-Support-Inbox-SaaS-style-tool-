import { z } from "zod";

import { retryFailedTicketNotification } from "@/features/notifications/application/manage-notifications";
import {
  AuthenticationRequiredError,
  requireTenantMembership,
  TenantAccessDeniedError,
} from "@/server/auth/authorization";

const ticketIdSchema = z.string().uuid();
const payloadSchema = z.strictObject({ tenantId: z.string().uuid() });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ ticketId: string }> },
) {
  const { ticketId } = await params;
  if (!ticketIdSchema.safeParse(ticketId).success) {
    return Response.json({ error: "A valid ticket is required." }, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) {
    return Response.json({ error: "A valid workspace is required." }, { status: 400 });
  }

  try {
    const principal = await requireTenantMembership(parsed.data.tenantId);
    const queued = await retryFailedTicketNotification(
      principal.tenantId,
      ticketId,
      principal.userId,
    );
    if (!queued) {
      return Response.json(
        { error: "There is no failed notification to retry." },
        { status: 409 },
      );
    }
    return Response.json({ status: "pending" }, { status: 202 });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof TenantAccessDeniedError) {
      return Response.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }
}
