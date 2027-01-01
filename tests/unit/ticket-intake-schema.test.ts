import { describe, expect, it } from "vitest";

import {
  publicTicketIdempotencyKeySchema,
  ticketCreationInputSchema,
} from "@/features/tickets/schemas";

const validInput = {
  tenantId: "36a7e5ea-0d87-4eb7-aef3-b2bce33e8a37",
  subject: "Cannot access my account",
  body: "I am unable to sign in after resetting my password.",
};

describe("ticketCreationInputSchema", () => {
  it("accepts issue details and trims surrounding whitespace", () => {
    expect(ticketCreationInputSchema.parse({
      ...validInput,
      subject: "  Cannot access my account  ",
      body: "  I am unable to sign in after resetting my password.  ",
    })).toEqual(validInput);
  });

  it.each([
    ["tenantId", "not-a-uuid"],
    ["subject", "Hi"],
    ["subject", "x".repeat(201)],
    ["body", "Too short"],
    ["body", "x".repeat(5001)],
  ])("rejects invalid %s", (field, value) => {
    const result = ticketCreationInputSchema.safeParse({
      ...validInput,
      [field]: value,
    });

    expect(result.success).toBe(false);
  });

  it("rejects missing required fields", () => {
    expect(
      ticketCreationInputSchema.safeParse({
        tenantId: validInput.tenantId,
      }).success,
    ).toBe(false);
  });

  it("rejects caller-supplied customer identity fields", () => {
    expect(ticketCreationInputSchema.safeParse({
      ...validInput,
      customerName: "Impersonated user",
      customerEmail: "impostor@example.com",
    }).success).toBe(false);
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
