import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";

import { SupportInboxLogo } from "@/components/support-inbox-logo";
import { PublicTicketForm } from "@/features/tickets/ui/public-ticket-form";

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

export default async function NewTicketPage({
  searchParams,
}: PublicTicketPageProps = {}) {
  const params = (await searchParams) ?? {};
  const tenantId =
    params.tenantId ??
    (params.tenantSlug || params.tenant ? "" : process.env.DEFAULT_TENANT_ID) ??
    "";
  const tenantSlug = params.tenantSlug ?? params.tenant ?? "";

  return (
    <main className="ticket-page">
      <section className="ticket-form-panel" aria-labelledby="ticket-heading">
        <header className="ticket-page-header">
          <SupportInboxLogo
            href={
              tenantSlug
                ? `/inbox?tenantSlug=${encodeURIComponent(tenantSlug)}`
                : "/inbox"
            }
          />
          <Link
            className="primary-button"
            href={
              tenantSlug
                ? `/inbox?tenantSlug=${encodeURIComponent(tenantSlug)}`
                : "/inbox"
            }
          >
            &larr; Back to inbox
          </Link>
        </header>

        <div className="ticket-form-wrap">
          <p className="ticket-kicker">CONTACT SUPPORT</p>
          <h1 id="ticket-heading">How can we help?</h1>
          <p className="ticket-intro">
            Tell us what is happening and our team will get back to you.
          </p>

          {tenantId || tenantSlug ? (
            <PublicTicketForm
              tenantId={tenantId}
              tenantSlug={tenantSlug}
              idempotencyKey={randomUUID()}
            />
          ) : (
            <p className="workspace-error" role="alert">
              This request form is not linked to a workspace. Ask the support
              team for its ticket intake link.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
