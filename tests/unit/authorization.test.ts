import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/config", () => ({
  auth: vi.fn(),
}));

const dbMocks = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  return { limit, where, from, select };
});

vi.mock("@/server/db", () => ({
  db: { select: dbMocks.select },
}));

import { auth } from "@/server/auth/config";
import {
  AuthenticationRequiredError,
  canCreateWorkspace,
  isSuperAdmin,
  requireTenantAdminOrSuperAdmin,
  requireTenantAdmin,
  requireTenantMembership,
  requireSuperAdmin,
  SuperAdminRequiredError,
  TenantAdminRequiredError,
  TenantAccessDeniedError,
} from "@/server/auth/authorization";

const mockAuth = vi.mocked(auth);
const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";

describe("requireTenantMembership", () => {
  beforeEach(() => {
    dbMocks.limit.mockReset();
  });

  it("rejects an unauthenticated request", async () => {
    mockAuth.mockResolvedValueOnce(null as never);

    await expect(requireTenantMembership(tenantId)).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
  });

  it("rejects an invalid tenant identifier", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);

    await expect(requireTenantMembership("not-a-uuid")).rejects.toBeInstanceOf(
      TenantAccessDeniedError,
    );
  });

  it("rejects a valid session without tenant membership", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);
    dbMocks.limit.mockResolvedValueOnce([]);

    await expect(requireTenantMembership(tenantId)).rejects.toBeInstanceOf(
      TenantAccessDeniedError,
    );
  });

  it("returns the authenticated tenant principal for an agent membership", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);
    dbMocks.limit.mockResolvedValueOnce([
      { tenantId, role: "agent" },
    ]);

    await expect(requireTenantMembership(tenantId)).resolves.toEqual({
      userId: "user-1",
      tenantId,
      role: "agent",
    });
  });

  it("rejects an agent when administrator access is required", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);
    dbMocks.limit.mockResolvedValueOnce([{ tenantId, role: "agent" }]);

    await expect(requireTenantAdmin(tenantId)).rejects.toBeInstanceOf(
      TenantAdminRequiredError,
    );
  });

  it("returns the principal for an administrator", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);
    dbMocks.limit.mockResolvedValueOnce([{ tenantId, role: "admin" }]);

    await expect(requireTenantAdmin(tenantId)).resolves.toEqual({
      userId: "user-1",
      tenantId,
      role: "admin",
    });
  });

  it("recognizes the configured super admin email case-insensitively", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    process.env.SUPER_ADMIN_EMAIL = " ADMIN@example.com ";
    dbMocks.limit.mockResolvedValueOnce([{ email: "Admin@Example.com" }]);

    try {
      await expect(isSuperAdmin("user-1")).resolves.toBe(true);
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
    }
  });

  it("allows workspace administrators to create workspaces", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    delete process.env.SUPER_ADMIN_EMAIL;
    dbMocks.limit.mockResolvedValueOnce([{ userId: "user-1" }]);

    try {
      await expect(canCreateWorkspace("user-1")).resolves.toBe(true);
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
    }
  });

  it("denies workspace creation to users who are neither admins nor super admins", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    delete process.env.SUPER_ADMIN_EMAIL;
    dbMocks.limit.mockResolvedValueOnce([]);

    try {
      await expect(canCreateWorkspace("user-1")).resolves.toBe(false);
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
    }
  });

  it("allows the configured super admin to create workspaces", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    process.env.SUPER_ADMIN_EMAIL = "admin@example.com";
    dbMocks.limit.mockResolvedValueOnce([{ email: "admin@example.com" }]);

    try {
      await expect(canCreateWorkspace("user-1")).resolves.toBe(true);
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
    }
  });

  it("allows the configured super admin to manage a tenant they do not belong to", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    process.env.SUPER_ADMIN_EMAIL = "admin@example.com";
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);
    dbMocks.limit
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ email: "admin@example.com" }])
      .mockResolvedValueOnce([{ id: tenantId }]);

    try {
      await expect(requireTenantAdminOrSuperAdmin(tenantId)).resolves.toEqual({
        userId: "user-1",
        tenantId,
      });
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
    }
  });

  it("rejects a user who is not the configured super admin", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    process.env.SUPER_ADMIN_EMAIL = "admin@example.com";
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1" },
    } as never);
    dbMocks.limit.mockResolvedValueOnce([]);

    try {
      await expect(requireSuperAdmin()).rejects.toBeInstanceOf(
        SuperAdminRequiredError,
      );
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
    }
  });
});
