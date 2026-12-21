import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  isSuperAdmin: vi.fn(),
  requireTenantAdminOrSuperAdmin: vi.fn(),
}));

const dbMocks = vi.hoisted(() => {
  const results: unknown[][] = [];
  const forUpdate = vi.fn(() => Promise.resolve(results.shift() ?? []));
  const where = vi.fn(() => ({ for: forUpdate }));
  const from = vi.fn(() => ({
    innerJoin: vi.fn(() => ({ where })),
    where,
  }));
  const select = vi.fn(() => ({ from }));
  const updateWhere = vi.fn();
  const set = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set }));
  const deleteWhere = vi.fn();
  const deleteRows = vi.fn(() => ({ where: deleteWhere }));
  type TransactionMock = {
    delete: typeof deleteRows;
    select: typeof select;
    update: typeof update;
  };
  const transaction: TransactionMock = { delete: deleteRows, select, update };
  const transactionRunner = vi.fn(
    (callback: (transaction: TransactionMock) => Promise<unknown>) =>
      callback(transaction),
  );

  return {
    deleteRows,
    deleteWhere,
    forUpdate,
    results,
    select,
    set,
    transaction,
    transactionRunner,
    update,
    updateWhere,
    where,
  };
});

vi.mock("@/server/auth/authorization", () => authMocks);
vi.mock("@/server/db", () => ({
  db: { transaction: dbMocks.transactionRunner },
}));

import {
  isSuperAdmin,
  requireTenantAdminOrSuperAdmin,
} from "@/server/auth/authorization";
import {
  changeTeamMemberRole,
  removeTeamMember,
} from "@/server/auth/manage-team-members";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const principal = { userId: "admin-1", tenantId };

describe("team member management", () => {
  beforeEach(() => {
    vi.mocked(isSuperAdmin).mockReset().mockResolvedValue(false);
    vi.mocked(requireTenantAdminOrSuperAdmin).mockReset();
    vi.mocked(requireTenantAdminOrSuperAdmin).mockResolvedValue(principal);
    dbMocks.results.length = 0;
    dbMocks.forUpdate.mockClear();
    dbMocks.select.mockClear();
    dbMocks.update.mockClear();
    dbMocks.set.mockClear();
    dbMocks.updateWhere.mockReset().mockResolvedValue(undefined);
    dbMocks.deleteRows.mockClear();
    dbMocks.deleteWhere.mockReset().mockResolvedValue(undefined);
    dbMocks.transactionRunner.mockClear();
  });

  it("updates a member role after authorization", async () => {
    dbMocks.results.push(
      [{ id: tenantId }],
      [{ role: "agent" }],
      [{ userId: "agent-1", role: "agent", email: "agent@example.com" }],
    );

    await expect(
      changeTeamMemberRole(tenantId, "agent-1", "admin"),
    ).resolves.toBe("updated");

    expect(requireTenantAdminOrSuperAdmin).toHaveBeenCalledWith(tenantId);
    expect(dbMocks.set).toHaveBeenCalledWith({ role: "admin" });
  });

  it("does not demote the last workspace administrator", async () => {
    dbMocks.results.push(
      [{ id: tenantId }],
      [{ role: "admin" }],
      [{ userId: "admin-1", role: "admin", email: "admin@example.com" }],
    );

    await expect(
      changeTeamMemberRole(tenantId, "admin-1", "agent"),
    ).resolves.toBe("last-admin");
    expect(dbMocks.update).not.toHaveBeenCalled();
  });

  it("removes an agent from only the requested workspace", async () => {
    dbMocks.results.push(
      [{ id: tenantId }],
      [{ role: "agent" }],
      [
        { userId: "agent-1", role: "agent", email: "agent@example.com" },
        { userId: "admin-1", role: "admin", email: "owner@example.com" },
      ],
    );

    await expect(removeTeamMember(tenantId, "agent-1")).resolves.toBe(
      "removed",
    );

    expect(requireTenantAdminOrSuperAdmin).toHaveBeenCalledWith(tenantId);
    expect(dbMocks.deleteRows).toHaveBeenCalledOnce();
    expect(dbMocks.deleteWhere).toHaveBeenCalledOnce();
  });

  it("does not remove the last workspace administrator", async () => {
    dbMocks.results.push(
      [{ id: tenantId }],
      [{ role: "admin" }],
      [{ userId: "admin-1", role: "admin", email: "admin@example.com" }],
    );

    await expect(removeTeamMember(tenantId, "admin-1")).resolves.toBe(
      "last-admin",
    );
    expect(dbMocks.deleteRows).not.toHaveBeenCalled();
  });

  it("rejects unauthorized role changes before opening a transaction", async () => {
    vi.mocked(requireTenantAdminOrSuperAdmin).mockRejectedValueOnce(
      new Error("Workspace administrator access is required."),
    );

    await expect(
      changeTeamMemberRole(tenantId, "agent-1", "admin"),
    ).rejects.toThrow("Workspace administrator access is required.");
    expect(dbMocks.transactionRunner).not.toHaveBeenCalled();
  });

  it("does not change or remove the configured super-admin account", async () => {
    vi.mocked(isSuperAdmin).mockResolvedValue(true);

    await expect(
      changeTeamMemberRole(tenantId, "super-admin-1", "agent"),
    ).resolves.toBe("protected-super-admin");
    await expect(
      removeTeamMember(tenantId, "super-admin-1"),
    ).resolves.toBe("protected-super-admin");
    expect(dbMocks.transactionRunner).not.toHaveBeenCalled();
  });

  it("allows demoting the only workspace admin when a super admin remains in the workspace", async () => {
    const previousSuperAdminEmail = process.env.SUPER_ADMIN_EMAIL;
    process.env.SUPER_ADMIN_EMAIL = "platform@example.com";
    dbMocks.results.push(
      [{ id: tenantId }],
      [{ role: "admin" }],
      [
        { userId: "admin-1", role: "admin", email: "admin@example.com" },
        { userId: "super-admin-1", role: "agent", email: "platform@example.com" },
      ],
    );

    try {
      await expect(
        changeTeamMemberRole(tenantId, "admin-1", "agent"),
      ).resolves.toBe("updated");
      expect(dbMocks.set).toHaveBeenCalledWith({ role: "agent" });
    } finally {
      if (previousSuperAdminEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousSuperAdminEmail;
      }
    }
  });
});
