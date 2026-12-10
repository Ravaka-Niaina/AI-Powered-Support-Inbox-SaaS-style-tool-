import { describe, expect, it } from "vitest";

import {
  publicTicketIdempotencyKeySchema,
  publicTicketInputSchema,
} from "@/features/tickets/schemas";

const validInput = {
  tenantId: "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37",
  customerName: "  Ada Lovelace  ",
  customerEmail: " ada@example.com ",
  subject: "Cannot access my account",
  body: "I am unable to sign in after resetting my password.",
};

describe("publicTicketInputSchema", () => {
  it("accepts valid details and trims surrounding whitespace", () => {
    expect(publicTicketInputSchema.parse(validInput)).toEqual({
      ...validInput,
      customerName: "Ada Lovelace",
      customerEmail: "ada@example.com",
    });
  });

  it.each([
    ["tenantId", "not-a-uuid"],
    ["customerName", "A"],
    ["customerName", "x".repeat(101)],
    ["customerEmail", "not-an-email"],
    ["customerEmail", `${"x".repeat(250)}@example.com`],
    ["subject", "Hi"],
    ["subject", "x".repeat(201)],
    ["body", "Too short"],
    ["body", "x".repeat(5001)],
  ])("rejects invalid %s", (field, value) => {
    const result = publicTicketInputSchema.safeParse({
      ...validInput,
      [field]: value,
    });

    expect(result.success).toBe(false);
  });

  it("rejects missing required fields", () => {
    expect(
      publicTicketInputSchema.safeParse({
        tenantId: validInput.tenantId,
      }).success,
    ).toBe(false);
  });
});

describe("publicTicketIdempotencyKeySchema", () => {
  it("accepts bounded keys and trims whitespace", () => {
    expect(publicTicketIdempotencyKeySchema.parse(" request-123 ")).toBe(
      "request-123",
    );
  });

  it("rejects empty or oversized keys", () => {
    expect(publicTicketIdempotencyKeySchema.safeParse("  ").success).toBe(
      false,
    );
    expect(
      publicTicketIdempotencyKeySchema.safeParse("x".repeat(256)).success,
    ).toBe(false);
  });
});
