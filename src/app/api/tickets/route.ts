import { ZodError } from "zod";

import {
  resolveTenantId,
  submitTicket,
  TenantNotFoundError,
  TicketSubmissionError,
} from "@/features/tickets/application/submit-ticket";
import {
  listTickets,
} from "@/features/tickets/application/manage-tickets";
import {
  publicTicketIdempotencyKeySchema,
  ticketCreationInputSchema,
  ticketDashboardQuerySchema,
} from "@/features/tickets/schemas";
import {
  AuthenticationRequiredError,
  requireTenantMembership,
  TenantAccessDeniedError,
} from "@/server/auth/authorization";
import { checkRateLimit, getClientIp } from "@/server/rate-limit/rate-limit";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const tenantId = url.searchParams.get("tenantId");
  if (!tenantId) {
    return Response.json({ error: "A workspace is required." }, { status: 400 });
  }

  const filters = ticketDashboardQuerySchema.safeParse({
    status: url.searchParams.get("status") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    priority: url.searchParams.get("priority") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
  });
  if (!filters.success) {
    return Response.json(
      { error: "Invalid ticket filters.", fieldErrors: filters.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    await requireTenantMembership(tenantId);
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof TenantAccessDeniedError) {
      return Response.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  return Response.json(await listTickets(tenantId, filters.data), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const rateLimit = await checkRateLimit(getClientIp(request.headers));
  if (!rateLimit.allowed) {
    return Response.json(
      { error: "Too many submissions. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object") {
    return Response.json({ error: "Invalid submission." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  let tenantId: string | undefined;
  try {
    tenantId = await resolveTenantId(
      typeof payload.tenantId === "string" ? payload.tenantId : undefined,
      typeof payload.tenantSlug === "string" ? payload.tenantSlug : undefined,
    );
  } catch (error) {
    if (error instanceof TicketSubmissionError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }

  const parsed = ticketCreationInputSchema.safeParse({
    tenantId,
    subject: payload.subject,
    body: payload.body,
  });
  if (!parsed.success) {
    return Response.json(
      {
        error: "Please correct the highlighted fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
  }

  const rawIdempotencyKey =
    request.headers.get("Idempotency-Key") ??
    (typeof payload.idempotencyKey === "string"
      ? payload.idempotencyKey
      : undefined);
  const parsedIdempotencyKey = rawIdempotencyKey?.trim()
    ? publicTicketIdempotencyKeySchema.safeParse(rawIdempotencyKey)
    : undefined;
  if (parsedIdempotencyKey && !parsedIdempotencyKey.success) {
    return Response.json(
      { error: "Idempotency key must be 255 characters or fewer." },
      { status: 400 },
    );
  }
  const idempotencyKey = parsedIdempotencyKey?.success
    ? parsedIdempotencyKey.data
    : undefined;

  try {
    const principal = await requireTenantMembership(tenantId);
    const result = await submitTicket(
      parsed.data,
      principal.userId,
      idempotencyKey,
    );
    return Response.json(
      {
        ticketId: result.ticketId,
        tenantId: result.tenantId,
        duplicate: result.duplicate,
        message: "Your ticket has been created.",
      },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return Response.json({ error: "Invalid ticket data." }, { status: 400 });
    }
    if (error instanceof TenantNotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof AuthenticationRequiredError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof TenantAccessDeniedError) {
      return Response.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }
}
