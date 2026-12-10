import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { auth } from "./config";
import { db } from "@/server/db";
import { memberships, type MemberRole } from "@/server/db/schema";

const tenantIdSchema = z.string().uuid();

export class AuthenticationRequiredError extends Error {
  constructor() {
    super("Authentication is required.");
    this.name = "AuthenticationRequiredError";
  }
}

export class TenantAccessDeniedError extends Error {
  constructor() {
    super("The authenticated user is not a member of this tenant.");
    this.name = "TenantAccessDeniedError";
  }
}

export class TenantAdminRequiredError extends Error {
  constructor() {
    super("Workspace administrator access is required.");
    this.name = "TenantAdminRequiredError";
  }
}

export interface TenantPrincipal {
  userId: string;
  tenantId: string;
  role: MemberRole;
}

export async function requireTenantMembership(
  requestedTenantId: string,
): Promise<TenantPrincipal> {
  const parsedTenantId = tenantIdSchema.safeParse(requestedTenantId);
  if (!parsedTenantId.success) {
    throw new TenantAccessDeniedError();
  }

  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    throw new AuthenticationRequiredError();
  }

  const [membership] = await db
    .select({
      tenantId: memberships.tenantId,
      role: memberships.role,
    })
    .from(memberships)
    .where(
      and(
        eq(memberships.tenantId, parsedTenantId.data),
        eq(memberships.userId, userId),
      ),
    )
    .limit(1);

  if (!membership) {
    throw new TenantAccessDeniedError();
  }

  return {
    userId,
    tenantId: membership.tenantId,
    role: membership.role,
  };
}

export async function requireTenantAdmin(
  requestedTenantId: string,
): Promise<TenantPrincipal> {
  const principal = await requireTenantMembership(requestedTenantId);
  if (principal.role !== "admin") {
    throw new TenantAdminRequiredError();
  }
  return principal;
}
