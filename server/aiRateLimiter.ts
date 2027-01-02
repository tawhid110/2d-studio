import crypto from 'node:crypto';

export interface AiQuotaSnapshot {
  remainingToday: number;
  dailyLimit: number;
  globalRemainingToday: number;
  globalDailyLimit: number;
  cooldownRemainingSec: number;
  cooldownSeconds: number;
  resetsAtUtc: string;
}

export interface AiRateLimiterOptions {
  dailyLimitPerUser: number;
  globalDailyLimit: number;
  cooldownMs: number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
  nowFn?: () => number;
}

export type AcquireResult =
  | {
      allowed: true;
      release: (consumed: boolean) => void;
    }
  | {
      allowed: false;
      status: 429;
      reason: 'in_flight' | 'cooldown' | 'user_daily_limit' | 'global_daily_limit';
      message: string;
      retryAfterSec: number;
      quota: AiQuotaSnapshot;
    };

interface UserUsageBucket {
  dayKey: string;
  count: number;
  lastRequestMs: number;
}

interface CacheEntry {
  value: string;
  expiresAtMs: number;
}

function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getNextUtcMidnightIso(nowMs: number): string {
  const d = new Date(nowMs);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  return new Date(next).toISOString();
}

function getSecondsUntilUtcMidnight(nowMs: number): number {
  const d = new Date(nowMs);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(1, Math.ceil((next - nowMs) / 1000));
}

export function buildAiCacheKey(parts: readonly string[]): string {
  const hash = crypto.createHash('sha256');
  for (const part of parts) {
    hash.update(part);
    hash.update('\0');
  }
  return hash.digest('hex');
}

export class AiRateLimiter {
  private readonly dailyLimitPerUser: number;
  private readonly globalDailyLimit: number;
  private readonly cooldownMs: number;
  private readonly cacheTtlMs: number;
  private readonly maxCacheEntries: number;
  private readonly nowFn: () => number;

  private globalDayKey: string;
  private globalCount = 0;
  private readonly userBuckets = new Map<string, UserUsageBucket>();
  private readonly inFlightUsers = new Set<string>();
  private readonly responseCache = new Map<string, CacheEntry>();

  constructor(options: AiRateLimiterOptions) {
    this.dailyLimitPerUser = Math.max(1, Math.floor(options.dailyLimitPerUser));
    this.globalDailyLimit = Math.max(1, Math.floor(options.globalDailyLimit));
    this.cooldownMs = Math.max(0, Math.floor(options.cooldownMs));
    this.cacheTtlMs = Math.max(0, Math.floor(options.cacheTtlMs ?? 10 * 60 * 1000));
    this.maxCacheEntries = Math.max(1, Math.floor(options.maxCacheEntries ?? 60));
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.globalDayKey = getUtcDayKey(this.nowFn());
  }

  private rollDayIfNeeded(nowMs: number): string {
    const today = getUtcDayKey(nowMs);
    if (today !== this.globalDayKey) {
      this.globalDayKey = today;
      this.globalCount = 0;
      for (const [uid, bucket] of this.userBuckets.entries()) {
        if (bucket.dayKey !== today && nowMs - bucket.lastRequestMs >= this.cooldownMs) {
          this.userBuckets.delete(uid);
        }
      }
    }
    return today;
  }

  private getUserBucket(uid: string, today: string): UserUsageBucket {
    const existing = this.userBuckets.get(uid);
    if (!existing) {
      return { dayKey: today, count: 0, lastRequestMs: 0 };
    }
    if (existing.dayKey !== today) {
      return { dayKey: today, count: 0, lastRequestMs: existing.lastRequestMs };
    }
    return existing;
  }

  getQuotaSnapshot(uid: string): AiQuotaSnapshot {
    const nowMs = this.nowFn();
    const today = this.rollDayIfNeeded(nowMs);
    const bucket = this.getUserBucket(uid, today);
    const remainingToday = Math.max(0, this.dailyLimitPerUser - bucket.count);
    const globalRemainingToday = Math.max(0, this.globalDailyLimit - this.globalCount);
    const elapsedMs = bucket.lastRequestMs > 0 ? nowMs - bucket.lastRequestMs : this.cooldownMs;
    const cooldownRemainingSec =
      elapsedMs < this.cooldownMs ? Math.ceil((this.cooldownMs - elapsedMs) / 1000) : 0;

    return {
      remainingToday,
      dailyLimit: this.dailyLimitPerUser,
      globalRemainingToday,
      globalDailyLimit: this.globalDailyLimit,
      cooldownRemainingSec,
      cooldownSeconds: Math.ceil(this.cooldownMs / 1000),
      resetsAtUtc: getNextUtcMidnightIso(nowMs),
    };
  }

  getCachedResponse(cacheKey: string): string | null {
    if (this.cacheTtlMs <= 0) return null;
    const entry = this.responseCache.get(cacheKey);
    if (!entry) return null;
    const nowMs = this.nowFn();
    if (nowMs >= entry.expiresAtMs) {
      this.responseCache.delete(cacheKey);
      return null;
    }
    // Refresh LRU order
    this.responseCache.delete(cacheKey);
    this.responseCache.set(cacheKey, entry);
    return entry.value;
  }

  setCachedResponse(cacheKey: string, value: string): void {
    if (this.cacheTtlMs <= 0 || !value) return;
    const nowMs = this.nowFn();
    if (this.responseCache.has(cacheKey)) {
      this.responseCache.delete(cacheKey);
    } else if (this.responseCache.size >= this.maxCacheEntries) {
      const oldestKey = this.responseCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.responseCache.delete(oldestKey);
      }
    }
    this.responseCache.set(cacheKey, {
      value,
      expiresAtMs: nowMs + this.cacheTtlMs,
    });
  }

  tryAcquire(uid: string): AcquireResult {
    const nowMs = this.nowFn();
    const today = this.rollDayIfNeeded(nowMs);
    const bucket = this.getUserBucket(uid, today);
    const snapshot = this.getQuotaSnapshot(uid);

    if (this.inFlightUsers.has(uid)) {
      return {
        allowed: false,
        status: 429,
        reason: 'in_flight',
        message: 'An AI request is already running for your account. Please wait a moment.',
        retryAfterSec: 3,
        quota: snapshot,
      };
    }

    if (this.globalCount >= this.globalDailyLimit) {
      const retryAfterSec = getSecondsUntilUtcMidnight(nowMs);
      return {
        allowed: false,
        status: 429,
        reason: 'global_daily_limit',
        message: 'Daily studio AI free-tier budget has been reached. Resets at midnight UTC.',
        retryAfterSec,
        quota: snapshot,
      };
    }

    if (bucket.count >= this.dailyLimitPerUser) {
      const retryAfterSec = getSecondsUntilUtcMidnight(nowMs);
      return {
        allowed: false,
        status: 429,
        reason: 'user_daily_limit',
        message: `You reached your daily limit of ${this.dailyLimitPerUser} AI generations. Resets at midnight UTC.`,
        retryAfterSec,
        quota: snapshot,
      };
    }

    if (snapshot.cooldownRemainingSec > 0) {
      return {
        allowed: false,
        status: 429,
        reason: 'cooldown',
        message: `Please wait ${snapshot.cooldownRemainingSec}s before your next AI generation.`,
        retryAfterSec: snapshot.cooldownRemainingSec,
        quota: snapshot,
      };
    }

    this.inFlightUsers.add(uid);
    let released = false;

    return {
      allowed: true,
      release: (consumed: boolean) => {
        if (released) return;
        released = true;
        this.inFlightUsers.delete(uid);
        if (!consumed) return;

        const doneMs = this.nowFn();
        const doneDay = this.rollDayIfNeeded(doneMs);
        const current = this.getUserBucket(uid, doneDay);
        this.userBuckets.set(uid, {
          dayKey: doneDay,
          count: current.count + 1,
          lastRequestMs: doneMs,
        });
        this.globalCount += 1;
      },
    };
  }
}
