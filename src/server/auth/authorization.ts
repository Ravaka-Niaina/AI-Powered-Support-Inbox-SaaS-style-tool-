import "server-only";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { auth } from "./config";
import { db } from "@/server/db";
import { memberships, tenants, users, type MemberRole } from "@/server/db/schema";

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

export class SuperAdminRequiredError extends Error {
  constructor() {
    super("Platform administrator access is required.");
    this.name = "SuperAdminRequiredError";
  }
}

export interface TenantPrincipal {
  userId: string;
  tenantId: string;
  role: MemberRole;
}

export interface TenantManagementPrincipal {
  userId: string;
  tenantId: string;
}

export async function isSuperAdmin(userId: string): Promise<boolean> {
  const configuredEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!configuredEmail) {
    return false;
  }
  if (!z.email().safeParse(configuredEmail).success) {
    throw new Error("SUPER_ADMIN_EMAIL must contain a valid email address.");
  }

  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user?.email.trim().toLowerCase() === configuredEmail;
}

export async function canCreateWorkspace(userId: string): Promise<boolean> {
  if (await isSuperAdmin(userId)) {
    return true;
  }

  const [adminMembership] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.role, "admin")))
    .limit(1);

  return Boolean(adminMembership);
}

export async function requireSuperAdmin(): Promise<{ userId: string }> {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    throw new AuthenticationRequiredError();
  }
  if (!(await isSuperAdmin(userId))) {
    throw new SuperAdminRequiredError();
  }

  return { userId };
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

export async function requireTenantAdminOrSuperAdmin(
  requestedTenantId: string,
): Promise<TenantManagementPrincipal> {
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

  if (membership?.role === "admin") {
    return { userId, tenantId: membership.tenantId };
  }

  if (await isSuperAdmin(userId)) {
    const [tenant] = await db
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.id, parsedTenantId.data))
      .limit(1);
    if (tenant) {
      return { userId, tenantId: tenant.id };
    }
  }

  if (membership) {
    throw new TenantAdminRequiredError();
  }
  throw new TenantAccessDeniedError();
}
