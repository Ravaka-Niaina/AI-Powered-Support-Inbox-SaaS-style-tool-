import "server-only";

import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";

import { db } from "@/server/db";
import { publicIntakeRateLimits } from "@/server/db/schema";

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export async function checkRateLimit(
  key: string,
  limit = 5,
  windowMs = 10 * 60 * 1000,
): Promise<RateLimitResult> {
  if (!key.trim()) {
    throw new Error("A rate-limit key is required.");
  }
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit >= 2_147_483_647 ||
    !Number.isFinite(windowMs) ||
    windowMs < 1
  ) {
    throw new RangeError("Rate-limit settings must be positive values.");
  }

  const hashedKey = createHash("sha256").update(key).digest("hex");
  await db
    .delete(publicIntakeRateLimits)
    .where(
      sql`${publicIntakeRateLimits.windowEndsAt} < now() - interval '1 day'`,
    );

  const [bucket] = await db
    .insert(publicIntakeRateLimits)
    .values({
      key: hashedKey,
      count: 1,
      windowEndsAt: sql`now() + (${windowMs} * interval '1 millisecond')`,
    })
    .onConflictDoUpdate({
      target: publicIntakeRateLimits.key,
      set: {
        count: sql`CASE WHEN ${publicIntakeRateLimits.windowEndsAt} <= now() THEN 1 ELSE LEAST(${publicIntakeRateLimits.count} + 1, ${limit + 1}) END`,
        windowEndsAt: sql`CASE WHEN ${publicIntakeRateLimits.windowEndsAt} <= now() THEN now() + (${windowMs} * interval '1 millisecond') ELSE ${publicIntakeRateLimits.windowEndsAt} END`,
      },
    })
    .returning({
      count: publicIntakeRateLimits.count,
      windowEndsAt: publicIntakeRateLimits.windowEndsAt,
    });

  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((bucket.windowEndsAt.getTime() - Date.now()) / 1000),
  );
  return {
    allowed: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds,
  };
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return headers.get("x-real-ip")?.trim() || "unknown";
}
