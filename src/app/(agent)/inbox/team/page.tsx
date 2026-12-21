import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";

import { SupportInboxLogo } from "@/components/support-inbox-logo";
import { agentEmailSchema } from "@/features/tenants/schemas";
import {
  changeTeamMemberRole,
  removeTeamMember,
} from "@/server/auth/manage-team-members";
import { provisionExistingAgent } from "@/server/auth/provision-agent";
import { isSuperAdmin } from "@/server/auth/authorization";
import { auth } from "@/server/auth/config";
import { db } from "@/server/db";
import { memberships, tenants, users } from "@/server/db/schema";

export const metadata: Metadata = {
  title: "Manage team | Support Inbox",
};

const statusMessages: Record<string, string> = {
  added: "Agent added to the workspace.",
  "already-member": "That account is already a workspace member.",
  "user-not-found":
    "No account uses that email yet. Save a pending invitation instead.",
  "invalid-email": "Enter a valid email address.",
  "member-updated": "Team member role updated.",
  "member-removed": "Team member removed from the workspace.",
  "member-unchanged": "That team member already has the selected role.",
  "member-not-found": "That account is no longer a workspace member.",
  "last-admin":
    "A workspace must retain at least one administrator or platform super admin.",
  "protected-super-admin":
    "The platform super admin cannot be removed or have their role changed.",
  "invalid-member": "The team member details are invalid.",
};

export default async function TeamPage({
  searchParams,
}: {
  searchParams?: Promise<{ tenantSlug?: string; status?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const params = (await searchParams) ?? {};
  const platformSuperAdmin = await isSuperAdmin(session.user.id);
  const [memberWorkspace] = params.tenantSlug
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
            eq(tenants.slug, params.tenantSlug),
          ),
        )
        .limit(1)
    : [];
  const [platformWorkspace] =
    platformSuperAdmin && params.tenantSlug && !memberWorkspace
      ? await db
          .select({
            id: tenants.id,
            name: tenants.name,
            slug: tenants.slug,
          })
          .from(tenants)
          .where(eq(tenants.slug, params.tenantSlug))
          .limit(1)
      : [];
  const workspace =
    memberWorkspace ??
    (platformWorkspace ? { ...platformWorkspace, role: null } : undefined);

  if (!workspace) {
    redirect("/inbox");
  }

  async function provisionAgentAction(formData: FormData) {
    "use server";

    const currentSession = await auth();
    if (!currentSession?.user?.id) {
      redirect("/login");
    }

    const parsedEmail = agentEmailSchema.safeParse(formData.get("email"));
    if (!parsedEmail.success) {
      redirect(
        `/inbox/team?tenantSlug=${encodeURIComponent(workspace.slug)}&status=invalid-email`,
      );
    }

    const status = await provisionExistingAgent(workspace.id, parsedEmail.data);
    redirect(
      `/inbox/team?tenantSlug=${encodeURIComponent(workspace.slug)}&status=${status}`,
    );
  }

  async function changeMemberRoleAction(formData: FormData) {
    "use server";

    const currentSession = await auth();
    if (!currentSession?.user?.id) {
      redirect("/login");
    }

    const result = await changeTeamMemberRole(
      workspace.id,
      formData.get("userId"),
      formData.get("role"),
    );
    const status =
      result === "updated"
        ? "member-updated"
        : result === "unchanged"
          ? "member-unchanged"
          : result === "not-found"
            ? "member-not-found"
            : result === "last-admin"
              ? "last-admin"
              : "invalid-member";
    redirect(
      `/inbox/team?tenantSlug=${encodeURIComponent(workspace.slug)}&status=${status}`,
    );
  }

  async function removeMemberAction(formData: FormData) {
    "use server";

    const currentSession = await auth();
    if (!currentSession?.user?.id) {
      redirect("/login");
    }

    const result = await removeTeamMember(workspace.id, formData.get("userId"));
    const status =
      result === "removed"
        ? "member-removed"
        : result === "not-found"
          ? "member-not-found"
          : result === "last-admin"
            ? "last-admin"
            : "invalid-member";
    redirect(
      `/inbox/team?tenantSlug=${encodeURIComponent(workspace.slug)}&status=${status}`,
    );
  }

  if (workspace.role !== "admin" && !platformSuperAdmin) {
    return (
      <main className="team-page">
        <section className="team-card">
          <SupportInboxLogo />
          <p className="dashboard-date">WORKSPACE ACCESS</p>
          <h1>Administrator access required</h1>
          <p>Only workspace administrators can manage team membership.</p>
          <Link className="primary-button" href="/inbox">
            Back to inbox
          </Link>
        </section>
      </main>
    );
  }

  const members = await db
    .select({
      userId: memberships.userId,
      name: users.name,
      email: users.email,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.tenantId, workspace.id))
    .orderBy(asc(users.name));

  const statusMessage =
    params.status && Object.hasOwn(statusMessages, params.status)
      ? statusMessages[params.status]
      : undefined;
  const successfulStatus = [
    "added",
    "member-updated",
    "member-removed",
  ].includes(params.status ?? "");
  const configuredSuperAdminEmail =
    process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();

  return (
    <main className="team-page">
      <section className="team-card">
        <SupportInboxLogo />
        <Link
          className="team-back-link"
          href={`/inbox?tenantSlug=${encodeURIComponent(workspace.slug)}`}
        >
          &larr; Back to {workspace.name}
        </Link>
        <p className="dashboard-date">WORKSPACE SETTINGS</p>
        <h1>Manage team</h1>
        <p>
          Add an existing account with password access to {workspace.name}, or
          save an invitation for a new team member.
        </p>

        <Link
          className="team-invite-link"
          href={`/inbox/team/invite?tenantSlug=${encodeURIComponent(workspace.slug)}`}
        >
          Invite a team member
        </Link>

        {statusMessage ? (
          <p
            className={
              successfulStatus ? "team-status" : "team-status team-status-error"
            }
            role={successfulStatus ? "status" : "alert"}
          >
            {statusMessage}
          </p>
        ) : null}

        {workspace.role === "admin" || platformSuperAdmin ? (
          <form action={provisionAgentAction} className="team-form">
            <label htmlFor="agentEmail">
              Agent account email
              <input
                autoComplete="email"
                id="agentEmail"
                maxLength={254}
                name="email"
                placeholder="agent@example.com"
                required
                type="email"
              />
            </label>
            <button className="primary-button" type="submit">
              Add agent
            </button>
          </form>
        ) : null}

        <div className="team-members">
          <h2>Workspace members</h2>
          <ul>
            {members.map((member) => (
              <li key={member.userId}>
                <span>
                  <strong>{member.name}</strong>
                  <small>{member.email}</small>
                  {member.email.trim().toLowerCase() ===
                  configuredSuperAdminEmail ? (
                    <span className="team-role">Platform super admin</span>
                  ) : null}
                </span>
                {member.email.trim().toLowerCase() ===
                configuredSuperAdminEmail ? null : (
                  <div className="team-member-actions">
                    <form action={changeMemberRoleAction}>
                      <input
                        name="userId"
                        type="hidden"
                        value={member.userId}
                      />
                      <label
                        className="visually-hidden"
                        htmlFor={`role-${member.userId}`}
                      >
                        Role for {member.name}
                      </label>
                      <select
                        defaultValue={member.role}
                        id={`role-${member.userId}`}
                        name="role"
                      >
                        <option value="agent">Agent</option>
                        <option value="tenant">Tenant</option>
                        <option value="admin">Administrator</option>
                      </select>
                      <button className="team-member-action" type="submit">
                        Update role
                      </button>
                    </form>
                    <form action={removeMemberAction}>
                      <input
                        name="userId"
                        type="hidden"
                        value={member.userId}
                      />
                      <button
                        className="team-member-action team-member-remove"
                        type="submit"
                      >
                        Remove
                      </button>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
