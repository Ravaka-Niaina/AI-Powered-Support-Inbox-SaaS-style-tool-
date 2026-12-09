import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkRateLimit,
  clearRateLimits,
  getClientIp,
} from "@/server/rate-limit/rate-limit";

describe("checkRateLimit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    clearRateLimits();
  });

  afterEach(() => {
    clearRateLimits();
    vi.useRealTimers();
  });

  it("allows requests up to the configured limit", () => {
    expect(checkRateLimit("client-a", 2, 60_000)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 60,
    });
    expect(checkRateLimit("client-a", 2, 60_000)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 60,
    });
  });

  it("blocks requests above the limit and reports the retry interval", () => {
    checkRateLimit("client-a", 1, 1500);

    expect(checkRateLimit("client-a", 1, 1500)).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 2,
    });
  });

  it("tracks keys independently and starts a fresh window after expiry", () => {
    checkRateLimit("client-a", 1, 1000);
    expect(checkRateLimit("client-b", 1, 1000).allowed).toBe(true);

    vi.advanceTimersByTime(1000);
    expect(checkRateLimit("client-a", 1, 1000)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 1,
    });
  });

  it("clears tracked limits", () => {
    checkRateLimit("client-a", 1, 1000);
    clearRateLimits();

    expect(checkRateLimit("client-a", 1, 1000).allowed).toBe(true);
  });
});

describe("getClientIp", () => {
  it("uses the first forwarded address", () => {
    const request = new Request("https://example.com", {
      headers: { "x-forwarded-for": "203.0.113.1, 10.0.0.1" },
    });

    expect(getClientIp(request)).toBe("203.0.113.1");
  });

  it("falls back to the real IP, then unknown", () => {
    expect(
      getClientIp(
        new Request("https://example.com", {
          headers: { "x-real-ip": "203.0.113.2" },
        }),
      ),
    ).toBe("203.0.113.2");
    expect(getClientIp(new Request("https://example.com"))).toBe("unknown");
  });
});
