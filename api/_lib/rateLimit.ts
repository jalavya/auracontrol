/**
 * In-memory burst + UTC daily rate limiter with stale-bucket pruning.
 * Why: Prevents rapid bursts or runaway Gemini spend without adding Redis infrastructure,
 * while pruning expired day/window buckets when size grows so long-lived instances do not
 * leak memory. State is per-process and does not synchronize across serverless instances.
 */
interface RateLimitDecision {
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
  pruneThreshold?: number;
}

interface ClientBucket {
  windowStartMs: number;
  windowCount: number;
  dayKey: string;
  dayCount: number;
}

const DEFAULT_BURST_WINDOW_MS = 60_000;
const DEFAULT_BURST_LIMIT = 12;
const DEFAULT_DAILY_LIMIT = 120;
const DEFAULT_PRUNE_THRESHOLD = 512;
const MS_PER_SECOND = 1000;
const UTC_DAY_PREFIX_LENGTH = 10;

function utcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, UTC_DAY_PREFIX_LENGTH);
}

function secondsUntilUtcMidnight(nowMs: number): number {
  const date = new Date(nowMs);
  const nextMidnightMs = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1,
  );
  return Math.max(1, Math.ceil((nextMidnightMs - nowMs) / MS_PER_SECOND));
}

function pruneExpiredBuckets(
  buckets: Map<string, ClientBucket>,
  today: string,
  nowMs: number,
  burstWindowMs: number,
): void {
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.dayKey !== today && nowMs - bucket.windowStartMs >= burstWindowMs) {
      buckets.delete(key);
    }
  }
}

export function createInMemoryRateLimiter(
  options: InMemoryRateLimiterOptions = {},
): RateLimiter {
  const burstWindowMs = options.burstWindowMs ?? DEFAULT_BURST_WINDOW_MS;
  const burstLimit = options.burstLimit ?? DEFAULT_BURST_LIMIT;
  const dailyLimit = options.dailyLimit ?? DEFAULT_DAILY_LIMIT;
  const pruneThreshold = options.pruneThreshold ?? DEFAULT_PRUNE_THRESHOLD;
  const buckets = new Map<string, ClientBucket>();

  return {
    checkAndConsume(clientKey: string, nowMs: number): RateLimitDecision {
      const today = utcDayKey(nowMs);
      if (buckets.size >= pruneThreshold) {
        pruneExpiredBuckets(buckets, today, nowMs, burstWindowMs);
      }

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
        return {
          allowed: false,
          retryAfterSeconds: secondsUntilUtcMidnight(nowMs),
          dailyRemaining: 0,
        };
      }

      if (existing.windowCount >= burstLimit) {
        const resetMs = existing.windowStartMs + burstWindowMs - nowMs;
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(resetMs / MS_PER_SECOND)),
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
