import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SupportInboxLogo } from "@/components/support-inbox-logo";
import { TicketCreationForm } from "@/features/tickets/ui/public-ticket-form";
import { auth } from "@/server/auth/config";

export const metadata: Metadata = {
  title: "Create a ticket | Support Inbox",
  description: "Create a ticket in your workspace.",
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
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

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
          <p className="ticket-kicker">NEW TICKET</p>
          <h1 id="ticket-heading">Create a ticket</h1>
          <p className="ticket-intro">
            Describe the issue. Your workspace profile will be associated
            automatically.
          </p>

          {tenantId || tenantSlug ? (
            <TicketCreationForm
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
