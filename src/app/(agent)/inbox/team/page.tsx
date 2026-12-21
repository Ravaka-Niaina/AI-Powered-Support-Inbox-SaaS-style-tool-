import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";

import { SupportInboxLogo } from "@/components/support-inbox-logo";
import { agentEmailSchema } from "@/features/tenants/schemas";
import { provisionExistingAgent } from "@/server/auth/provision-agent";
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
    "No account uses that email yet. Ask the agent to sign in with GitHub first.",
  "invalid-email": "Enter a valid email address.",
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
  const [workspace] = params.tenantSlug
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

  if (workspace.role !== "admin") {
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
          Add an existing GitHub account to {workspace.name}. Agents need to
          sign in once before they can be provisioned.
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
              params.status === "added"
                ? "team-status"
                : "team-status team-status-error"
            }
            role={params.status === "added" ? "status" : "alert"}
          >
            {statusMessage}
          </p>
        ) : null}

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

        <div className="team-members">
          <h2>Workspace members</h2>
          <ul>
            {members.map((member) => (
              <li key={member.email}>
                <span>
                  <strong>{member.name}</strong>
                  <small>{member.email}</small>
                </span>
                <span className="team-role">
                  {member.role === "admin" ? "Administrator" : "Agent"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
