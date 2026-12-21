import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { agentEmailSchema } from "@/features/tenants/schemas";
import {
  requireTenantAdminOrSuperAdmin,
  requireSuperAdmin,
} from "@/server/auth/authorization";
import { db } from "@/server/db";
import {
  memberships,
  teamInvitations,
  users,
} from "@/server/db/schema";

import { hashPassword } from "./password";

const invitationInputSchema = z.object({
  email: agentEmailSchema,
  password: z.string().min(12).max(128),
  role: z.enum(["agent", "admin", "tenant"]).default("agent"),
});

export type CreateInvitationResult =
  | "saved"
  | "already-member"
  | "invalid-input";

export async function createTeamInvitation(
  requestedTenantId: string,
  input: unknown,
): Promise<CreateInvitationResult> {
  const principal = await requireTenantAdminOrSuperAdmin(requestedTenantId);
  const parsedInvitation = invitationInputSchema.safeParse(input);
  if (!parsedInvitation.success) {
    return "invalid-input";
  }
  const invitation = parsedInvitation.data;
  if (invitation.role === "admin") {
    await requireSuperAdmin();
  }

  const [existingMember] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(memberships.tenantId, principal.tenantId),
        sql`lower(${users.email}) = ${invitation.email}`,
      ),
    )
    .limit(1);

  if (existingMember) {
    return "already-member";
  }

  const passwordHash = await hashPassword(invitation.password);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  await db
    .insert(teamInvitations)
    .values({
      tenantId: principal.tenantId,
      email: invitation.email,
      passwordHash,
      role: invitation.role,
      invitedByUserId: principal.userId,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: [teamInvitations.tenantId, teamInvitations.email],
      set: {
        passwordHash,
        role: invitation.role,
        invitedByUserId: principal.userId,
        status: "pending",
        createdAt: now,
        expiresAt,
      },
    });

  return "saved";
}
