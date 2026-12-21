import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  requireTenantAdminOrSuperAdmin: vi.fn(),
}));

const dbMocks = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  const returning = vi.fn();
  const onConflictDoNothing = vi.fn(() => ({ returning }));
  const values = vi.fn(() => ({ onConflictDoNothing }));
  const insert = vi.fn(() => ({ values }));

  return {
    from,
    insert,
    limit,
    onConflictDoNothing,
    returning,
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

import { requireTenantAdminOrSuperAdmin } from "@/server/auth/authorization";
import { db } from "@/server/db";
import { provisionExistingAgent } from "@/server/auth/provision-agent";

const tenantId = "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37";
const principal = { userId: "admin-1", tenantId, role: "admin" as const };

describe("provisionExistingAgent", () => {
  beforeEach(() => {
    vi.mocked(requireTenantAdminOrSuperAdmin).mockReset();
    vi.mocked(requireTenantAdminOrSuperAdmin).mockResolvedValue(principal);
    dbMocks.limit.mockReset();
    dbMocks.returning.mockReset();
    dbMocks.select.mockClear();
    dbMocks.insert.mockClear();
    dbMocks.values.mockClear();
    dbMocks.onConflictDoNothing.mockClear();
  });

  it("does not query or mutate users if the caller is not an administrator", async () => {
    vi.mocked(requireTenantAdminOrSuperAdmin).mockRejectedValueOnce(
      new Error("Administrator access required."),
    );

    await expect(
      provisionExistingAgent(tenantId, "agent@example.com"),
    ).rejects.toThrow("Administrator access required.");
    expect(db.select).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("reports when the account has not signed in yet", async () => {
    dbMocks.limit.mockResolvedValueOnce([]);

    await expect(
      provisionExistingAgent(tenantId, "agent@example.com"),
    ).resolves.toBe("user-not-found");
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("adds a registered account as an agent", async () => {
    dbMocks.limit.mockResolvedValueOnce([{ id: "agent-1" }]);
    dbMocks.limit.mockResolvedValueOnce([]);
    dbMocks.returning.mockResolvedValueOnce([{ userId: "agent-1" }]);

    await expect(
      provisionExistingAgent(tenantId, " AGENT@EXAMPLE.COM "),
    ).resolves.toBe("added");
    expect(dbMocks.values).toHaveBeenCalledWith({
      tenantId,
      userId: "agent-1",
      role: "agent",
    });
    expect(dbMocks.onConflictDoNothing).toHaveBeenCalled();
  });

  it("reports an account that is already a member", async () => {
    dbMocks.limit.mockResolvedValueOnce([{ id: "agent-1" }]);
    dbMocks.limit.mockResolvedValueOnce([{ userId: "agent-1" }]);

    await expect(
      provisionExistingAgent(tenantId, "agent@example.com"),
    ).resolves.toBe("already-member");
    expect(db.insert).not.toHaveBeenCalled();
  });
});
