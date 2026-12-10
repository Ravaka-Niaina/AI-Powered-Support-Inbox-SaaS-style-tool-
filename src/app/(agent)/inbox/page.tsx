import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";

import { workspaceInputSchema } from "@/features/tenants/schemas";
import InboxDashboard from "@/features/inbox/ui/inbox-dashboard";
import { auth, signOut } from "@/server/auth/config";
import { db } from "@/server/db";
import { memberships, tenants } from "@/server/db/schema";

export const metadata: Metadata = {
  title: "Inbox | Support Inbox",
};

async function signOutAction() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

export default async function InboxPage({
  searchParams,
}: {
  searchParams?: Promise<{ workspaceError?: string; tenantSlug?: string }>;
} = {}) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const workspaces = await db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, session.user.id));

  async function createWorkspaceAction(formData: FormData) {
    "use server";

    const currentSession = await auth();
    if (!currentSession?.user?.id) {
      redirect("/login");
    }

    const parsed = workspaceInputSchema.safeParse({
      name: formData.get("workspaceName"),
      slug: formData.get("workspaceSlug"),
    });
    if (!parsed.success) {
      redirect("/inbox?workspaceError=invalid");
    }

    try {
      await db.transaction(async (transaction) => {
        const [workspace] = await transaction
          .insert(tenants)
          .values(parsed.data)
          .returning({ id: tenants.id });

        await transaction.insert(memberships).values({
          tenantId: workspace.id,
          userId: currentSession.user.id,
          role: "admin",
        });
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        redirect("/inbox?workspaceError=slug-taken");
      }
      throw error;
    }

    redirect("/inbox");
  }

  const params = (await searchParams) ?? {};
  const selectedWorkspace = params.tenantSlug
    ? workspaces.find((workspace) => workspace.slug === params.tenantSlug)
    : undefined;

  if (selectedWorkspace) {
    return (
      <InboxDashboard
        tenantId={selectedWorkspace.id}
        workspaceName={selectedWorkspace.name}
        workspaceSlug={selectedWorkspace.slug}
        agentName={session.user.name ?? "Support agent"}
        canManageMembers={selectedWorkspace.role === "admin"}
        signOutAction={signOutAction}
      />
    );
  }

  const workspaceError =
    params.workspaceError === "slug-taken"
      ? "That workspace address is already in use. Choose another slug."
      : params.workspaceError === "invalid"
        ? "Enter a valid workspace name and slug."
        : params.tenantSlug
          ? "You don’t have access to that workspace. Choose one you belong to."
          : undefined;

  return (
    <main className="inbox-shell">
      <header className="inbox-header">
        <div className="inbox-header-brand">
          <span className="support-brand-mark" aria-hidden="true">
            S
          </span>
          <strong>Support Inbox</strong>
        </div>
        <form action={signOutAction}>
          <button className="signout-button" type="submit">
            Sign out
          </button>
        </form>
      </header>
      <section className="inbox-empty">
        <p className="auth-kicker">WELCOME</p>
        <h1>
          {session.user.name ? `Hello, ${session.user.name}` : "Your inbox"}
        </h1>
        {workspaces.length > 0 ? (
          <>
            <p>Choose a workspace to open its support dashboard.</p>
            {params.tenantSlug && workspaceError ? (
              <p className="workspace-error" role="alert">
                {workspaceError}
              </p>
            ) : null}
            <div className="inbox-workspaces">
              {workspaces.map((workspace) => (
                <div className="workspace-choice" key={workspace.id}>
                  <Link
                    className="workspace-link"
                    href={`/inbox?tenantSlug=${encodeURIComponent(workspace.slug)}`}
                  >
                    <span className="workspace-link-copy">
                      <strong>{workspace.name}</strong>
                      <span>Open inbox dashboard</span>
                    </span>
                    <span aria-hidden="true">&#8599;</span>
                  </Link>
                  <Link
                    className="workspace-intake-link"
                    href={`/tickets/new?tenantSlug=${encodeURIComponent(workspace.slug)}`}
                  >
                    Open public ticket form
                  </Link>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <p>
              Create your first workspace to get a tenant context for ticket
              intake.
            </p>
            {workspaceError ? (
              <p className="workspace-error" role="alert">
                {workspaceError}
              </p>
            ) : null}
            <form action={createWorkspaceAction} className="workspace-form">
              <label htmlFor="workspaceName">
                Workspace name
                <input
                  id="workspaceName"
                  name="workspaceName"
                  minLength={2}
                  maxLength={100}
                  required
                />
              </label>
              <label htmlFor="workspaceSlug">
                Workspace slug
                <input
                  id="workspaceSlug"
                  name="workspaceSlug"
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  minLength={2}
                  maxLength={63}
                  autoCapitalize="none"
                  required
                />
              </label>
              <button className="ticket-submit" type="submit">
                Create workspace
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
