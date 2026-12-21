import "server-only";

import { and, eq } from "drizzle-orm";

import { agentEmailSchema } from "@/features/tenants/schemas";
import { requireTenantAdminOrSuperAdmin } from "@/server/auth/authorization";
import { db } from "@/server/db";
import { memberships, users } from "@/server/db/schema";

export type ProvisionAgentResult =
  | "added"
  | "already-member"
  | "user-not-found";

export async function provisionExistingAgent(
  tenantId: string,
  rawEmail: string,
): Promise<ProvisionAgentResult> {
  const principal = await requireTenantAdminOrSuperAdmin(tenantId);
  const email = agentEmailSchema.parse(rawEmail);
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user) {
    return "user-not-found";
  }

  const [membership] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, principal.tenantId),
        eq(memberships.userId, user.id),
      ),
    )
    .limit(1);

  if (membership) {
    return "already-member";
  }

  const [created] = await db
    .insert(memberships)
    .values({
      tenantId: principal.tenantId,
      userId: user.id,
      role: "agent",
    })
    .onConflictDoNothing()
    .returning({ userId: memberships.userId });

  return created ? "added" : "already-member";
}
