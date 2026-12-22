export interface RateLimiterOptions {
  max: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

export interface RateLimiter {
  check(key: string, nowMs?: number): RateLimitResult;
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const buckets = new Map<string, number[]>();

  return {
    check(key: string, nowMs: number = Date.now()): RateLimitResult {
      const timestamps = (buckets.get(key) ?? []).filter((ts) => nowMs - ts < options.windowMs);
      if (timestamps.length >= options.max) {
        buckets.set(key, timestamps);
        const oldest = timestamps[0] ?? nowMs;
        return {
          allowed: false,
          retryAfterMs: Math.max(0, options.windowMs - (nowMs - oldest)),
        };
      }
      timestamps.push(nowMs);
      buckets.set(key, timestamps);
      return { allowed: true, retryAfterMs: 0 };
    },
  };
}
