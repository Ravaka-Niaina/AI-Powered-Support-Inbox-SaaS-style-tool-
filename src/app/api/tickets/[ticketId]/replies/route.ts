import { z } from "zod";

import {
  getTicketReplies,
  queueTicketReply,
  retryFailedReply,
  saveTicketReply,
} from "@/features/replies/application/manage-replies";
import {
  ticketReplyInputSchema,
  ticketReplyRetrySchema,
} from "@/features/tickets/schemas";
import {
  AuthenticationRequiredError,
  requireTenantMembership,
  TenantAccessDeniedError,
} from "@/server/auth/authorization";

const ticketIdSchema = z.string().uuid();

export async function GET(
  request: Request,
  { params }: { params: Promise<{ ticketId: string }> },
) {
  const { ticketId } = await params;
  if (!ticketIdSchema.safeParse(ticketId).success) {
    return Response.json({ error: "A valid ticket is required." }, { status: 400 });
  }

  const tenantId = new URL(request.url).searchParams.get("tenantId");
  const parsedTenantId = z.string().uuid().safeParse(tenantId);
  if (!parsedTenantId.success) {
    return Response.json({ error: "A valid workspace is required." }, { status: 400 });
  }

  try {
    const principal = await requireTenantMembership(parsedTenantId.data);
    const result = await getTicketReplies(
      principal.tenantId,
      ticketId,
      principal.userId,
    );
    if (!result) {
      return Response.json({ error: "Ticket not found." }, { status: 404 });
    }
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return authorizationErrorResponse(error);
  }
}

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

  const parsed = ticketReplyInputSchema.safeParse(payload);
  const retryParsed = ticketReplyRetrySchema.safeParse(payload);
  if (retryParsed.success) {
    try {
      const principal = await requireTenantMembership(retryParsed.data.tenantId);
      const queued = await retryFailedReply(
        principal.tenantId,
        ticketId,
        retryParsed.data.replyId,
        principal.userId,
      );
      if (!queued) {
        return Response.json(
          { error: "There is no failed reply to retry." },
          { status: 409 },
        );
      }
      return Response.json({ status: "pending" }, { status: 202 });
    } catch (error) {
      return authorizationErrorResponse(error);
    }
  }

  if (!parsed.success) {
    return Response.json(
      {
        error: "Invalid reply. Replies must contain 1 to 10,000 characters.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  try {
    const principal = await requireTenantMembership(parsed.data.tenantId);
    const result =
      parsed.data.action === "send"
        ? await queueTicketReply(
            principal.tenantId,
            ticketId,
            principal.userId,
            parsed.data,
          )
        : await saveTicketReply(
            principal.tenantId,
            ticketId,
            principal.userId,
            parsed.data,
          );

    if (result.kind === "not-found") {
      return Response.json({ error: "Ticket not found." }, { status: 404 });
    }
    if (result.kind === "pending") {
      return Response.json(
        { error: "A reply is already being delivered.", replyId: result.replyId },
        { status: 409 },
      );
    }
    return Response.json(result, { status: parsed.data.action === "send" ? 202 : 200 });
  } catch (error) {
    return authorizationErrorResponse(error);
  }
}

function authorizationErrorResponse(error: unknown): Response {
  if (error instanceof AuthenticationRequiredError) {
    return Response.json({ error: error.message }, { status: 401 });
  }
  if (error instanceof TenantAccessDeniedError) {
    return Response.json({ error: error.message }, { status: 403 });
  }
  throw error;
}
