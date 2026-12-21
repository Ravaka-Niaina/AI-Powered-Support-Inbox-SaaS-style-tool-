import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  requireTenantAdminOrSuperAdmin: vi.fn(),
}));

const dbMocks = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const innerJoin = vi.fn(() => ({ where }));
  const from = vi.fn(() => ({ innerJoin }));
  const select = vi.fn(() => ({ from }));
  const onConflictDoUpdate = vi.fn();
  const values = vi.fn(() => ({ onConflictDoUpdate }));
  const insert = vi.fn(() => ({ values }));

  return {
    from,
    insert,
    limit,
    onConflictDoUpdate,
    select,
    values,
    where,
  };
});

vi.mock("@/server/auth/authorization", () => authMocks);
vi.mock("@/server/db", () => ({
  db: {
    insert: dbMocks.insert,
    select: dbMocks.select,
  },
}));
vi.mock("@/server/auth/password", () => ({
  hashPassword: vi.fn().mockResolvedValue("secure-hash"),
}));

import {
  requireSuperAdmin,
  requireTenantAdminOrSuperAdmin,
} from "@/server/auth/authorization";
import { createTeamInvitation } from "@/server/auth/team-invitations";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const principal = { userId: "admin-1", tenantId, role: "admin" as const };

describe("createTeamInvitation", () => {
  beforeEach(() => {
    vi.mocked(requireTenantAdminOrSuperAdmin).mockReset();
    vi.mocked(requireTenantAdminOrSuperAdmin).mockResolvedValue(principal);
    vi.mocked(requireSuperAdmin).mockReset();
    vi.mocked(requireSuperAdmin).mockResolvedValue({ userId: "admin-1" });
    dbMocks.limit.mockReset().mockResolvedValue([]);
    dbMocks.onConflictDoUpdate.mockReset().mockResolvedValue(undefined);
    dbMocks.select.mockClear();
    dbMocks.insert.mockClear();
    dbMocks.values.mockClear();
  });

  it("saves an administrator invitation only after super-admin authorization", async () => {
    await expect(
      createTeamInvitation(tenantId, {
        email: "admin@example.com",
        password: "a-secure-password-123",
        role: "admin",
      }),
    ).resolves.toBe("saved");

    expect(requireSuperAdmin).toHaveBeenCalledOnce();
    expect(dbMocks.values).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId,
        email: "admin@example.com",
        passwordHash: "secure-hash",
        role: "admin",
        invitedByUserId: "admin-1",
      }),
    );
  });

  it("does not create an administrator invitation for a non-super-admin", async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValueOnce(
      new Error("Platform administrator access is required."),
    );

    await expect(
      createTeamInvitation(tenantId, {
        email: "admin@example.com",
        password: "a-secure-password-123",
        role: "admin",
      }),
    ).rejects.toThrow("Platform administrator access is required.");
    expect(dbMocks.insert).not.toHaveBeenCalled();
  });

  it("keeps workspace administrator invitations at agent role", async () => {
    await expect(
      createTeamInvitation(tenantId, {
        email: "agent@example.com",
        password: "a-secure-password-123",
      }),
    ).resolves.toBe("saved");

    expect(requireSuperAdmin).not.toHaveBeenCalled();
    expect(dbMocks.values).toHaveBeenCalledWith(
      expect.objectContaining({ role: "agent" }),
    );
  });
});
