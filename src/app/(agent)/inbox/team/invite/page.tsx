import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";

import { SupportInboxLogo } from "@/components/support-inbox-logo";
import { isSuperAdmin } from "@/server/auth/authorization";
import { auth } from "@/server/auth/config";
import { createTeamInvitation } from "@/server/auth/team-invitations";
import { db } from "@/server/db";
import { memberships, tenants } from "@/server/db/schema";

import { PasswordGenerator } from "./password-generator";

export const metadata: Metadata = {
  title: "Invite a team member | Support Inbox",
};

export default async function InviteAgentPage({
  searchParams,
}: {
  searchParams: Promise<{ tenantSlug?: string; status?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const { tenantSlug } = await searchParams;
  const platformSuperAdmin = await isSuperAdmin(session.user.id);
  const [memberWorkspace] = tenantSlug
    ? await db
        .select({
          id: tenants.id,
          name: tenants.name,
          slug: tenants.slug,
          role: memberships.role,
        })
        .from(memberships)
        .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
        .where(
          and(
            eq(memberships.userId, session.user.id),
            eq(tenants.slug, tenantSlug),
          ),
        )
        .limit(1)
    : [];
  const [platformWorkspace] =
    platformSuperAdmin && tenantSlug && !memberWorkspace
      ? await db
          .select({
            id: tenants.id,
            name: tenants.name,
            slug: tenants.slug,
          })
          .from(tenants)
          .where(eq(tenants.slug, tenantSlug))
          .limit(1)
      : [];
  const workspace =
    memberWorkspace ??
    (platformWorkspace ? { ...platformWorkspace, role: null } : undefined);

  if (!workspace) {
    redirect("/inbox");
  }

  const teamUrl = `/inbox/team?tenantSlug=${encodeURIComponent(workspace.slug)}`;
  const invitationUrl = `/inbox/team/invite?tenantSlug=${encodeURIComponent(workspace.slug)}`;

  if (workspace.role !== "admin" && !platformSuperAdmin) {
    return (
      <main className="team-page">
        <section className="team-card invitation-card">
          <SupportInboxLogo />
          <p className="dashboard-date">WORKSPACE ACCESS</p>
          <h1>Administrator access required</h1>
          <p>Only workspace administrators can invite team members.</p>
          <Link className="primary-button" href="/inbox">
            Back to inbox
          </Link>
        </section>
      </main>
    );
  }

  async function createInvitationAction(formData: FormData) {
    "use server";

    const statusUrl = (status: string) => `${invitationUrl}&status=${status}`;
    const result = await createTeamInvitation(workspace.id, {
      email: formData.get("email"),
      password: formData.get("password"),
      role: formData.get("role"),
    });

    redirect(statusUrl(result));
  }

  const { status } = await searchParams;
  const statusMessages: Record<string, string> = {
    saved: "Invitation saved. The password is stored securely as a hash.",
    "already-member": "This email address is already a workspace member.",
    "invalid-input":
      "Enter a valid email address and a password of at least 12 characters.",
  };
  const statusMessage =
    status && Object.hasOwn(statusMessages, status)
      ? statusMessages[status]
      : undefined;

  return (
    <main className="team-page">
      <section className="team-card invitation-card">
        <SupportInboxLogo />
        <Link className="team-back-link" href={teamUrl}>
          &larr; Back to team settings
        </Link>
        <p className="dashboard-date">WORKSPACE SETTINGS</p>
        <h1>Invite a team member</h1>
        <p>
          Save an invitation for {workspace.name}. Invitations are stored for
          seven days and are not emailed automatically.
        </p>

        {statusMessage ? (
          <p
            className={
              status === "saved"
                ? "team-status"
                : "team-status team-status-error"
            }
            role={status === "saved" ? "status" : "alert"}
          >
            {statusMessage}
          </p>
        ) : null}

        <form action={createInvitationAction} className="invitation-form">
          <label htmlFor="invitationEmail">Email address</label>
          <input
            autoComplete="email"
            id="invitationEmail"
            maxLength={254}
            name="email"
            placeholder="teammate@example.com"
            required
            type="email"
          />
          {platformSuperAdmin ? (
            <label htmlFor="invitationRole">Workspace role</label>
          ) : null}
          {platformSuperAdmin ? (
            <select
              defaultValue={workspace.role === "admin" ? "agent" : "admin"}
              id="invitationRole"
              name="role"
            >
              {workspace.role === "admin" ? (
                <option value="agent">Agent</option>
              ) : null}
              <option value="tenant">Tenant</option>
              <option value="admin">Administrator</option>
            </select>
          ) : (
            <input name="role" type="hidden" value="agent" />
          )}
          <PasswordGenerator />
          <button className="primary-button invitation-submit" type="submit">
            Submit invitation
          </button>
        </form>
      </section>
    </main>
  );
}
