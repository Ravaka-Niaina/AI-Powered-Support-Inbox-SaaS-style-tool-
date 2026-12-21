import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const outerLimit = vi.fn();
  const outerWhere = vi.fn(() =>
    Object.assign(Promise.resolve([] as Array<Record<string, unknown>>), {
      limit: outerLimit,
    }),
  );
  const outerFrom = vi.fn(() => ({ where: outerWhere }));
  const select = vi.fn(() => ({ from: outerFrom }));
  const transactionSelect = vi.fn();
  const membershipValues = vi.fn();
  const membershipConflict = vi.fn();
  const transactionInsert = vi.fn(() => ({
    values: membershipValues,
  }));
  const transactionUpdate = vi.fn();
  type TransactionMock = {
    insert: typeof transactionInsert;
    select: typeof transactionSelect;
    update: typeof transactionUpdate;
  };
  const transaction: TransactionMock = {
    insert: transactionInsert,
    select: transactionSelect,
    update: transactionUpdate,
  };
  const transactionRunner = vi.fn(
    (callback: (transaction: TransactionMock) => Promise<unknown>) =>
      callback(transaction),
  );

  return {
    membershipConflict,
    membershipValues,
    outerLimit,
    outerWhere,
    select,
    transaction,
    transactionInsert,
    transactionRunner,
    transactionSelect,
    transactionUpdate,
  };
});

vi.mock("@/server/db", () => ({
  db: {
    select: dbMocks.select,
    transaction: dbMocks.transactionRunner,
  },
}));
vi.mock("@/server/auth/password", () => ({
  verifyPassword: vi.fn().mockResolvedValue(true),
}));

import { authorizeInvitationCredentials } from "@/server/auth/credentials";

describe("authorizeInvitationCredentials", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMocks.outerWhere.mockReset().mockImplementation(() =>
      Object.assign(Promise.resolve([] as Array<Record<string, unknown>>), {
        limit: dbMocks.outerLimit,
      }),
    );
    dbMocks.outerLimit.mockReset();
    dbMocks.transactionUpdate.mockImplementation(() => ({
      set: () => ({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    }));
  });

  it("creates the membership with the role stored on the invitation", async () => {
    const invitation = {
      id: "invitation-1",
      tenantId: "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37",
      role: "admin",
      passwordHash: "secure-hash",
    };
    const membershipSelect = {
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          for: vi.fn().mockResolvedValue([invitation]),
        })),
      })),
    };
    const userSelect = {
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            for: vi.fn().mockResolvedValue([
              {
                id: "user-1",
                name: "Admin",
                email: "admin@example.com",
              },
            ]),
          })),
        })),
      })),
    };
    dbMocks.outerWhere.mockResolvedValueOnce([invitation]);
    dbMocks.transactionSelect
      .mockReturnValueOnce(membershipSelect)
      .mockReturnValueOnce(userSelect);
    dbMocks.membershipValues.mockReturnValueOnce({
      onConflictDoNothing: dbMocks.membershipConflict,
    });

    await expect(
      authorizeInvitationCredentials({
        email: "admin@example.com",
        password: "invited-password",
      }),
    ).resolves.toEqual({
      id: "user-1",
      name: "Admin",
      email: "admin@example.com",
    });

    expect(dbMocks.membershipValues).toHaveBeenCalledWith([
      {
        tenantId: invitation.tenantId,
        userId: "user-1",
        role: "admin",
      },
    ]);
  });

  it("authenticates the configured super admin using the environment password", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    const previousPassword = process.env.SUPER_ADMIN_PASSWORD;
    process.env.SUPER_ADMIN_EMAIL = "admin@example.com";
    process.env.SUPER_ADMIN_PASSWORD = "a-unique-super-admin-password";
    dbMocks.outerLimit.mockResolvedValueOnce([
      {
        id: "super-admin-1",
        name: "admin",
        email: "admin@example.com",
      },
    ]);

    try {
      await expect(
        authorizeInvitationCredentials({
          email: "ADMIN@example.com",
          password: "a-unique-super-admin-password",
        }),
      ).resolves.toEqual({
        id: "super-admin-1",
        name: "admin",
        email: "admin@example.com",
      });
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
      if (previousPassword === undefined) {
        delete process.env.SUPER_ADMIN_PASSWORD;
      } else {
        process.env.SUPER_ADMIN_PASSWORD = previousPassword;
      }
    }
  });

  it("does not fall back to invitation credentials for the configured super-admin email", async () => {
    const previousEmail = process.env.SUPER_ADMIN_EMAIL;
    const previousPassword = process.env.SUPER_ADMIN_PASSWORD;
    process.env.SUPER_ADMIN_EMAIL = "admin@example.com";
    process.env.SUPER_ADMIN_PASSWORD = "a-unique-super-admin-password";

    try {
      await expect(
        authorizeInvitationCredentials({
          email: "admin@example.com",
          password: "incorrect-password",
        }),
      ).resolves.toBeNull();
      expect(dbMocks.select).not.toHaveBeenCalled();
    } finally {
      if (previousEmail === undefined) {
        delete process.env.SUPER_ADMIN_EMAIL;
      } else {
        process.env.SUPER_ADMIN_EMAIL = previousEmail;
      }
      if (previousPassword === undefined) {
        delete process.env.SUPER_ADMIN_PASSWORD;
      } else {
        process.env.SUPER_ADMIN_PASSWORD = previousPassword;
      }
    }
  });
});
