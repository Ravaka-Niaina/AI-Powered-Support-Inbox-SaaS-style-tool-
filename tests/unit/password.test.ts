import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/server/auth/password";

describe("password hashing", () => {
  it("verifies the invitation password without storing it in plaintext", async () => {
    const password = "generated-strong-password-123!";
    const encodedHash = await hashPassword(password);

    expect(encodedHash).not.toContain(password);
    expect(await verifyPassword(password, encodedHash)).toBe(true);
    expect(await verifyPassword("incorrect-password", encodedHash)).toBe(false);
  });

  it("rejects malformed or unsupported password hashes", async () => {
    await expect(verifyPassword("password", "invalid")).resolves.toBe(false);
    await expect(
      verifyPassword("password", "scrypt$9999$8$1$0011$0011"),
    ).resolves.toBe(false);
  });
});
