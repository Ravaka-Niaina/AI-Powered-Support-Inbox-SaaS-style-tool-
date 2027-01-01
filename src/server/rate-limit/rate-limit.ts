import "server-only";
import { config } from "dotenv";

import { createHash } from "node:crypto";

config({path: ".env.local"});

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

const rateLimitWindows = [
  {
    name: "second",
    envName: "RATE_LIMIT_PER_SECOND",
    defaultLimit: 5,
    windowMs: 1_000,
  },
  {
    name: "minute",
    envName: "RATE_LIMIT_PER_MINUTE",
    defaultLimit: 30,
    windowMs: 60_000,
  },
  {
    name: "hour",
    envName: "RATE_LIMIT_PER_HOUR",
    defaultLimit: 100,
    windowMs: 60 * 60_000,
  },
  {
    name: "day",
    envName: "RATE_LIMIT_PER_DAY",
    defaultLimit: 500,
    windowMs: 24 * 60 * 60_000,
  },
] as const;

type RateLimitWindow = (typeof rateLimitWindows)[number];
type WindowName = RateLimitWindow["name"];
type WindowCount = { count: number; resetAt: number };
type RateLimitEntry = Record<WindowName, WindowCount>;

const globalForRateLimit = globalThis as typeof globalThis & {
  rateLimitStore?: Map<string, RateLimitEntry>;
};
const rateLimitStore =
  globalForRateLimit.rateLimitStore ??
  (globalForRateLimit.rateLimitStore = new Map<string, RateLimitEntry>());
let cleanupIterator: Iterator<[string, RateLimitEntry]> | undefined;
const cleanupBatchSize = 100;

function getConfiguredLimit(envName: string, defaultLimit: number): number {
  const value = process.env[envName]?.trim();
  if (!value) return defaultLimit;

  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit >= 2_147_483_647) {
    throw new RangeError(
      `${envName} must be a positive integer below 2147483647.`,
    );
  }
  return limit;
}

function cleanupExpiredEntries(now: number): void {
  cleanupIterator ??= rateLimitStore.entries();

  for (let scanned = 0; scanned < cleanupBatchSize; scanned += 1) {
    const next = cleanupIterator.next();
    if (next.done) {
      cleanupIterator = undefined;
      return;
    }

    const [key, entry] = next.value;
    if (rateLimitWindows.every((window) => entry[window.name].resetAt <= now)) {
      rateLimitStore.delete(key);
    }
  }
}

export function checkRateLimit(key: string): RateLimitResult {
  if (!key.trim()) {
    throw new Error("A rate-limit key is required.");
  }

  const configuredWindows = rateLimitWindows.map((window) => ({
    ...window,
    limit: getConfiguredLimit(window.envName, window.defaultLimit),
  }));
  const hashedKey = createHash("sha256").update(key).digest("hex");
  const now = Date.now();
  cleanupExpiredEntries(now);

  let entry = rateLimitStore.get(hashedKey);
  if (!entry) {
    entry = {
      second: {
        count: 0,
        resetAt: now + configuredWindows[0].windowMs,
      },
      minute: {
        count: 0,
        resetAt: now + configuredWindows[1].windowMs,
      },
      hour: {
        count: 0,
        resetAt: now + configuredWindows[2].windowMs,
      },
      day: {
        count: 0,
        resetAt: now + configuredWindows[3].windowMs,
      },
    };
    rateLimitStore.set(hashedKey, entry);
  }

  const buckets = configuredWindows.map((window) => {
    const bucket = entry[window.name];
    if (bucket.resetAt <= now) {
      bucket.count = 1;
      bucket.resetAt = now + window.windowMs;
    } else {
      bucket.count = Math.min(bucket.count + 1, window.limit + 1);
    }

    return { ...bucket, limit: window.limit };
  });
  const blockedBuckets = buckets.filter((bucket) => bucket.count > bucket.limit);

  return {
    allowed: blockedBuckets.length === 0,
    remaining: Math.min(
      ...buckets.map((bucket) => Math.max(0, bucket.limit - bucket.count)),
    ),
    retryAfterSeconds:
      blockedBuckets.length === 0
        ? 0
        : Math.max(
            1,
            ...blockedBuckets.map((bucket) =>
              Math.ceil((bucket.resetAt - now) / 1000),
            ),
          ),
  };
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return headers.get("x-real-ip")?.trim() || "unknown";
}
