import type { Metadata } from "next";

import {
  resolveTenantId,
  submitTicket,
  TenantNotFoundError,
} from "@/features/tickets/application/submit-ticket";
import { publicTicketInputSchema } from "@/features/tickets/schemas";
import { checkRateLimit } from "@/server/rate-limit/rate-limit";

export const metadata: Metadata = {
  title: "Submit a request | Support Inbox",
  description: "Send a support request to your workspace.",
};

export type PublicTicketPageProps = {
  searchParams?: Promise<{
    tenantId?: string;
    tenant?: string;
    tenantSlug?: string;
  }>;
};

export async function submitPublicTicketAction(formData: FormData) {
  "use server";

  const tenantId = String(formData.get("tenantId") ?? "").trim();
  const tenantSlug = String(formData.get("tenantSlug") ?? "").trim();
  const resolvedTenantId = await resolveTenantId(
    tenantId || process.env.DEFAULT_TENANT_ID,
    tenantSlug || undefined,
  );

  const rateLimit = checkRateLimit(`server-action:${resolvedTenantId}`);
  if (!rateLimit.allowed) {
    return {
      ok: false,
      error: "Too many submissions. Please try again later.",
    };
  }

  const parsed = publicTicketInputSchema.safeParse({
    tenantId: resolvedTenantId,
    customerName: formData.get("customerName"),
    customerEmail: formData.get("customerEmail"),
    subject: formData.get("subject"),
    body: formData.get("body"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please correct the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const idempotencyKey =
      String(formData.get("idempotencyKey") ?? "").trim() || undefined;
    const result = await submitTicket(parsed.data, idempotencyKey);
    return {
      ok: true,
      ticketId: result.ticketId,
      message: "Your request has been submitted.",
    };
  } catch (error) {
    if (error instanceof TenantNotFoundError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function submitTicketAction(formData: FormData) {
  "use server";
  return submitPublicTicketAction(formData);
}

async function submitPublicTicketFormAction(formData: FormData): Promise<void> {
  await submitPublicTicketAction(formData);
}

export default async function NewTicketPage({
  searchParams,
}: PublicTicketPageProps = {}) {
  const params = (await searchParams) ?? {};
  const tenantId =
    params.tenantId ?? process.env.DEFAULT_TENANT_ID ?? "";
  const tenantSlug =
    params.tenantSlug ?? params.tenant ?? "";

  return (
    <main className="ticket-page">
      <section className="ticket-form-panel" aria-labelledby="ticket-heading">
        <div className="ticket-brand">
          <span className="ticket-brand-mark" aria-hidden="true">S</span>
          <strong>Support Inbox</strong>
        </div>

        <div className="ticket-form-wrap">
          <p className="ticket-kicker">CONTACT SUPPORT</p>
          <h1 id="ticket-heading">How can we help?</h1>
          <p className="ticket-intro">
            Tell us what is happening and our team will get back to you.
          </p>

          <form className="ticket-form" action={submitPublicTicketFormAction}>
            <input type="hidden" name="tenantId" value={tenantId} />
            <input type="hidden" name="tenantSlug" value={tenantSlug} />

            <div className="ticket-field-row">
              <label htmlFor="customerName">
                Name
                <input
                  id="customerName"
                  name="customerName"
                  type="text"
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  required
                />
              </label>
              <label htmlFor="customerEmail">
                Email
                <input
                  id="customerEmail"
                  name="customerEmail"
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  required
                />
              </label>
            </div>

            <label htmlFor="subject">
              Subject
              <input
                id="subject"
                name="subject"
                type="text"
                minLength={3}
                maxLength={200}
                required
              />
            </label>

            <label htmlFor="body">
              Details
              <textarea
                id="body"
                name="body"
                minLength={10}
                maxLength={5000}
                rows={7}
                required
              />
            </label>

            <button className="ticket-submit" type="submit">
              Submit request
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
