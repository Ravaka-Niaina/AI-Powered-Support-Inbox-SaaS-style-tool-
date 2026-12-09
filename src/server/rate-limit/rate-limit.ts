const hits = new Map<string, { count: number; resetAt: number }>();

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export function checkRateLimit(
  key: string,
  limit = 5,
  windowMs = 10 * 60 * 1000,
): RateLimitResult {
  const now = Date.now();
  const existing = hits.get(key);
  const state =
    !existing || existing.resetAt <= now
      ? { count: 0, resetAt: now + windowMs }
      : existing;

  if (state.count >= limit) {
    hits.set(key, state);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((state.resetAt - now) / 1000)),
    };
  }

  state.count += 1;
  hits.set(key, state);
  return {
    allowed: true,
    remaining: Math.max(0, limit - state.count),
    retryAfterSeconds: Math.max(0, Math.ceil((state.resetAt - now) / 1000)),
  };
}

export const consumeRateLimit = checkRateLimit;

export function clearRateLimits() {
  hits.clear();
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}
