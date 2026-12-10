import { z } from "zod";

import { updateTicket } from "@/features/tickets/application/manage-tickets";
import { ticketMutationSchema } from "@/features/tickets/schemas";
import {
  AuthenticationRequiredError,
  requireTenantMembership,
  TenantAccessDeniedError,
} from "@/server/auth/authorization";

const tenantIdSchema = z.string().uuid();
const ticketIdSchema = z.string().uuid();

export async function PATCH(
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
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return Response.json({ error: "Invalid ticket update." }, { status: 400 });
  }
  const body = payload as Record<string, unknown>;
  const tenantId = tenantIdSchema.safeParse(body.tenantId);
  if (!tenantId.success) {
    return Response.json({ error: "A valid workspace is required." }, { status: 400 });
  }
  const changes = ticketMutationSchema.safeParse(body.changes);
  if (!changes.success) {
    return Response.json(
      { error: "Invalid ticket update.", fieldErrors: changes.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    const principal = await requireTenantMembership(tenantId.data);
    const updated = await updateTicket(
      tenantId.data,
      ticketId,
      principal.userId,
      changes.data,
    );
    if (!updated) {
      return Response.json({ error: "Ticket not found." }, { status: 404 });
    }
    return Response.json({ ticket: updated });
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
