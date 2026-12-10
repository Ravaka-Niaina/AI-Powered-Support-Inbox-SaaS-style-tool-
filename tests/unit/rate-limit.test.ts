import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => {
  const where = vi.fn();
  const deleteFrom = vi.fn(() => ({ where }));
  const returning = vi.fn();
  const onConflictDoUpdate = vi.fn(() => ({ returning }));
  const values = vi.fn((_value: unknown) => ({ onConflictDoUpdate }));
  const insert = vi.fn((_table: unknown) => ({ values }));
  return {
    deleteFrom,
    where,
    insert,
    values,
    onConflictDoUpdate,
    returning,
  };
});

vi.mock("@/server/db", () => ({
  db: {
    delete: dbMocks.deleteFrom,
    insert: dbMocks.insert,
  },
}));

import {
  checkRateLimit,
  getClientIp,
} from "@/server/rate-limit/rate-limit";
import { publicIntakeRateLimits } from "@/server/db/schema";

describe("checkRateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    dbMocks.deleteFrom.mockClear();
    dbMocks.where.mockClear();
    dbMocks.insert.mockClear();
    dbMocks.values.mockClear();
    dbMocks.onConflictDoUpdate.mockClear();
    dbMocks.returning.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses a database upsert and allows requests under the configured limit", async () => {
    dbMocks.returning
      .mockResolvedValueOnce([
        { count: 1, windowEndsAt: new Date("2026-01-01T00:01:00.000Z") },
      ])
      .mockResolvedValueOnce([
        { count: 2, windowEndsAt: new Date("2026-01-01T00:01:00.000Z") },
      ]);

    await expect(checkRateLimit("client-a", 2, 60_000)).resolves.toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 60,
    });
    await expect(checkRateLimit("client-a", 2, 60_000)).resolves.toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 60,
    });

    expect(dbMocks.insert).toHaveBeenCalledWith(publicIntakeRateLimits);
    expect(dbMocks.deleteFrom).toHaveBeenCalledWith(publicIntakeRateLimits);
    expect(dbMocks.values).toHaveBeenCalledTimes(2);
    expect(dbMocks.values.mock.calls[0][0]).toMatchObject({
      count: 1,
      key: expect.not.stringContaining("client-a"),
    });
    expect(dbMocks.onConflictDoUpdate).toHaveBeenCalledTimes(2);
  });

  it("denies requests over the limit and reports the time until reset", async () => {
    dbMocks.returning.mockResolvedValueOnce([
      { count: 2, windowEndsAt: new Date("2026-01-01T00:00:01.500Z") },
    ]);

    await expect(checkRateLimit("client-a", 1, 1500)).resolves.toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 2,
    });
  });

  it("rejects invalid rate-limit settings", async () => {
    await expect(checkRateLimit("client-a", 0)).rejects.toThrow(RangeError);
    await expect(checkRateLimit("  ")).rejects.toThrow(
      "A rate-limit key is required.",
    );
    expect(dbMocks.insert).not.toHaveBeenCalled();
  });
});

describe("getClientIp", () => {
  it("uses the first forwarded address", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.1, 10.0.0.1",
    });

    expect(getClientIp(headers)).toBe("203.0.113.1");
  });

  it("falls back to the real IP, then unknown", () => {
    expect(getClientIp(new Headers({ "x-real-ip": "203.0.113.2" }))).toBe(
      "203.0.113.2",
    );
    expect(getClientIp(new Headers())).toBe("unknown");
  });
});
