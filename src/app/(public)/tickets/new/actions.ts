"use server";

import { headers } from "next/headers";

import {
  resolveTenantId,
  submitTicket,
  TenantNotFoundError,
} from "@/features/tickets/application/submit-ticket";
import {
  publicTicketIdempotencyKeySchema,
  ticketCreationInputSchema,
} from "@/features/tickets/schemas";
import {
  AuthenticationRequiredError,
  requireTenantMembership,
  TenantAccessDeniedError,
} from "@/server/auth/authorization";
import { checkRateLimit, getClientIp } from "@/server/rate-limit/rate-limit";

export type TicketSubmissionState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors?: string[] }
  | { status: "success"; ticketId: string; message: string };

export async function submitTicketAction(
  _previousState: TicketSubmissionState,
  formData: FormData,
): Promise<TicketSubmissionState> {
  const requestHeaders = await headers();
  const rateLimit = await checkRateLimit(getClientIp(requestHeaders));
  if (!rateLimit.allowed) {
    return {
      status: "error",
      message: "Too many submissions. Please try again later.",
    };
  }

  const tenantId = String(formData.get("tenantId") ?? "").trim();
  const tenantSlug = String(formData.get("tenantSlug") ?? "").trim();
  const fallbackTenantId = tenantSlug
    ? undefined
    : process.env.DEFAULT_TENANT_ID;

  try {
    const resolvedTenantId = await resolveTenantId(
      tenantId || fallbackTenantId,
      tenantSlug || undefined,
    );
    const principal = await requireTenantMembership(resolvedTenantId);

    const parsed = ticketCreationInputSchema.safeParse({
      tenantId: resolvedTenantId,
      subject: formData.get("subject"),
      body: formData.get("body"),
    });

    if (!parsed.success) {
      return {
        status: "error",
        message: "Please correct the highlighted fields.",
        fieldErrors: parsed.error.issues.map((issue) => issue.message),
      };
    }

    const rawIdempotencyKey =
      String(formData.get("idempotencyKey") ?? "").trim() || undefined;
    const parsedIdempotencyKey = rawIdempotencyKey
      ? publicTicketIdempotencyKeySchema.safeParse(rawIdempotencyKey)
      : undefined;
    if (parsedIdempotencyKey && !parsedIdempotencyKey.success) {
      return {
        status: "error",
        message: "Invalid request reference. Refresh the form and try again.",
      };
    }

    const idempotencyKey = parsedIdempotencyKey?.success
      ? parsedIdempotencyKey.data
      : undefined;
    const result = await submitTicket(
      parsed.data,
      principal.userId,
      idempotencyKey,
    );

    return {
      status: "success",
      ticketId: result.ticketId,
      message: "Your ticket has been created.",
    };
  } catch (error) {
    if (error instanceof TenantNotFoundError) {
      return { status: "error", message: error.message };
    }
    if (error instanceof AuthenticationRequiredError) {
      return { status: "error", message: "Sign in to create a ticket." };
    }
    if (error instanceof TenantAccessDeniedError) {
      return {
        status: "error",
        message: "You do not have access to this workspace.",
      };
    }
    throw error;
  }
}