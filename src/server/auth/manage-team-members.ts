import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import {
  isSuperAdmin,
  requireTenantAdminOrSuperAdmin,
} from "@/server/auth/authorization";
import { db } from "@/server/db";
import { memberships, tenants, users } from "@/server/db/schema";

type TeamManagementTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

const memberIdSchema = z.string().min(1).max(255);
const memberRoleSchema = z.enum(["agent", "admin", "tenant"]);

export type ManageTeamMemberResult =
  | "updated"
  | "removed"
  | "unchanged"
  | "not-found"
  | "last-admin"
  | "protected-super-admin"
  | "invalid-input";

async function getWorkspaceAndMemberRoles(
  transaction: TeamManagementTransaction,
  tenantId: string,
  userId: string,
) {
  const [workspace] = await transaction
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .for("update");
  if (!workspace) {
    return { member: undefined, members: [] };
  }

  const [member] = await transaction
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, tenantId),
        eq(memberships.userId, userId),
      ),
    )
    .for("update");
  const members = await transaction
    .select({
      userId: memberships.userId,
      role: memberships.role,
      email: users.email,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.tenantId, tenantId))
    .for("update");

  return { member, members };
}

function isWorkspaceAdministratorOrSuperAdmin(
  member: { role: string; email: string },
): boolean {
  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return (
    member.role === "admin" ||
    (superAdminEmail !== undefined &&
      member.email.trim().toLowerCase() === superAdminEmail)
  );
}

export async function changeTeamMemberRole(
  tenantId: string,
  userId: unknown,
  requestedRole: unknown,
): Promise<ManageTeamMemberResult> {
  const principal = await requireTenantAdminOrSuperAdmin(tenantId);
  const parsedUserId = memberIdSchema.safeParse(userId);
  const parsedRole = memberRoleSchema.safeParse(requestedRole);
  if (!parsedUserId.success || !parsedRole.success) {
    return "invalid-input";
  }
  if (await isSuperAdmin(parsedUserId.data)) {
    return "protected-super-admin";
  }

  return db.transaction(async (transaction) => {
    const { member, members } = await getWorkspaceAndMemberRoles(
      transaction,
      principal.tenantId,
      parsedUserId.data,
    );

    if (!member) {
      return "not-found";
    }
    if (member.role === parsedRole.data) {
      return "unchanged";
    }

    const remainingElevatedMembers = members.filter(
      (workspaceMember) =>
        workspaceMember.userId !== parsedUserId.data &&
        isWorkspaceAdministratorOrSuperAdmin(workspaceMember),
    );
    if (
      parsedRole.data !== "admin" &&
      remainingElevatedMembers.length === 0
    ) {
      return "last-admin";
    }

    await transaction
      .update(memberships)
      .set({ role: parsedRole.data })
      .where(
        and(
          eq(memberships.tenantId, principal.tenantId),
          eq(memberships.userId, parsedUserId.data),
        ),
      );

    return "updated";
  });
}

export async function removeTeamMember(
  tenantId: string,
  userId: unknown,
): Promise<ManageTeamMemberResult> {
  const principal = await requireTenantAdminOrSuperAdmin(tenantId);
  const parsedUserId = memberIdSchema.safeParse(userId);
  if (!parsedUserId.success) {
    return "invalid-input";
  }
  if (await isSuperAdmin(parsedUserId.data)) {
    return "protected-super-admin";
  }

  return db.transaction(async (transaction) => {
    const { member, members } = await getWorkspaceAndMemberRoles(
      transaction,
      principal.tenantId,
      parsedUserId.data,
    );

    if (!member) {
      return "not-found";
    }

    const remainingElevatedMembers = members.filter(
      (workspaceMember) =>
        workspaceMember.userId !== parsedUserId.data &&
        isWorkspaceAdministratorOrSuperAdmin(workspaceMember),
    );
    if (remainingElevatedMembers.length === 0) {
      return "last-admin";
    }

    await transaction
      .delete(memberships)
      .where(
        and(
          eq(memberships.tenantId, principal.tenantId),
          eq(memberships.userId, parsedUserId.data),
        ),
      );

    return "removed";
  });
}
