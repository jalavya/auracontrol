export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  dailyRemaining: number;
}

export interface RateLimiter {
  checkAndConsume(clientKey: string, nowMs: number): RateLimitDecision;
}

export interface InMemoryRateLimiterOptions {
  burstWindowMs?: number;
  burstLimit?: number;
  dailyLimit?: number;
}

interface ClientBucket {
  windowStartMs: number;
  windowCount: number;
  dayKey: string;
  dayCount: number;
}

function utcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * In-memory burst + daily rate limiter.
 * Note: State lives in a single Node/serverless instance and does not synchronize across
 * horizontally scaled Vercel instances. No Redis is used in this run.
 */
export function createInMemoryRateLimiter(
  options: InMemoryRateLimiterOptions = {},
): RateLimiter {
  const burstWindowMs = options.burstWindowMs ?? 60_000;
  const burstLimit = options.burstLimit ?? 12;
  const dailyLimit = options.dailyLimit ?? 120;
  const buckets = new Map<string, ClientBucket>();

  return {
    checkAndConsume(clientKey: string, nowMs: number): RateLimitDecision {
      const today = utcDayKey(nowMs);
      const existing = buckets.get(clientKey);

      if (!existing) {
        buckets.set(clientKey, {
          windowStartMs: nowMs,
          windowCount: 1,
          dayKey: today,
          dayCount: 1,
        });
        return {
          allowed: true,
          retryAfterSeconds: 0,
          dailyRemaining: Math.max(0, dailyLimit - 1),
        };
      }

      if (existing.dayKey !== today) {
        existing.dayKey = today;
        existing.dayCount = 0;
      }

      if (nowMs - existing.windowStartMs >= burstWindowMs) {
        existing.windowStartMs = nowMs;
        existing.windowCount = 0;
      }

      if (existing.dayCount >= dailyLimit) {
        const nextMidnightMs = Date.UTC(
          new Date(nowMs).getUTCFullYear(),
          new Date(nowMs).getUTCMonth(),
          new Date(nowMs).getUTCDate() + 1,
        );
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((nextMidnightMs - nowMs) / 1000)),
          dailyRemaining: 0,
        };
      }

      if (existing.windowCount >= burstLimit) {
        const resetMs = existing.windowStartMs + burstWindowMs - nowMs;
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(resetMs / 1000)),
          dailyRemaining: Math.max(0, dailyLimit - existing.dayCount),
        };
      }

      existing.windowCount += 1;
      existing.dayCount += 1;

      return {
        allowed: true,
        retryAfterSeconds: 0,
        dailyRemaining: Math.max(0, dailyLimit - existing.dayCount),
      };
    },
  };
}
