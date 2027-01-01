import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkRateLimit,
  getClientIp,
} from "@/server/rate-limit/rate-limit";

describe("checkRateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    vi.stubEnv("RATE_LIMIT_PER_SECOND", "2");
    vi.stubEnv("RATE_LIMIT_PER_MINUTE", "2");
    vi.stubEnv("RATE_LIMIT_PER_HOUR", "2");
    vi.stubEnv("RATE_LIMIT_PER_DAY", "2");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("tracks requests in memory across all four configured windows", () => {
    expect(checkRateLimit("client-memory-a")).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 0,
    });
    expect(checkRateLimit("client-memory-a")).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });
  });

  it("denies requests over a window and resets its counter when the window expires", () => {
    vi.stubEnv("RATE_LIMIT_PER_SECOND", "1");
    vi.stubEnv("RATE_LIMIT_PER_MINUTE", "1");
    vi.stubEnv("RATE_LIMIT_PER_HOUR", "10");
    vi.stubEnv("RATE_LIMIT_PER_DAY", "10");

    expect(checkRateLimit("client-blocked-a")).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });
    expect(checkRateLimit("client-blocked-a")).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
    });

    vi.advanceTimersByTime(60_000);
    expect(checkRateLimit("client-blocked-a")).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });
  });

  it("rejects invalid rate-limit settings and empty keys", () => {
    vi.stubEnv("RATE_LIMIT_PER_SECOND", "0");
    expect(() => checkRateLimit("client-invalid-setting")).toThrow(RangeError);
    expect(() => checkRateLimit("  ")).toThrow("A rate-limit key is required.");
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
