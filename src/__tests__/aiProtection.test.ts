import { describe, expect, it } from 'vitest';

import { extractBearerToken, verifyFirebaseBearerToken } from '../../server/aiAuth';
import { AiRateLimiter, buildAiCacheKey } from '../../server/aiRateLimiter';

describe('AI Endpoint Auth & Free-Tier Rate Limiter', () => {
  it('parses valid Bearer headers and rejects malformed or missing headers', () => {
    expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(extractBearerToken('bearer   token123')).toBe('token123');
    expect(extractBearerToken('')).toBeNull();
    expect(extractBearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(extractBearerToken('Bearer ')).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });

  it('rejects missing Authorization header with 401', async () => {
    await expect(verifyFirebaseBearerToken(undefined)).rejects.toMatchObject({
      status: 401,
    });
  });

  it('enforces cooldown, per-user daily cap, and UTC rollover', () => {
    let now = Date.UTC(2027, 0, 2, 12, 0, 0);
    const limiter = new AiRateLimiter({
      dailyLimitPerUser: 2,
      globalDailyLimit: 10,
      cooldownMs: 15_000,
      nowFn: () => now,
    });

    const first = limiter.tryAcquire('user-a');
    expect(first.allowed).toBe(true);
    if (first.allowed) first.release(true);

    const blockedCooldown = limiter.tryAcquire('user-a');
    expect(blockedCooldown.allowed).toBe(false);
    if (!blockedCooldown.allowed) {
      expect(blockedCooldown.reason).toBe('cooldown');
      expect(blockedCooldown.retryAfterSec).toBe(15);
    }

    now += 16_000;
    const second = limiter.tryAcquire('user-a');
    expect(second.allowed).toBe(true);
    if (second.allowed) second.release(true);

    now += 20_000;
    const blockedDaily = limiter.tryAcquire('user-a');
    expect(blockedDaily.allowed).toBe(false);
    if (!blockedDaily.allowed) {
      expect(blockedDaily.reason).toBe('user_daily_limit');
      expect(blockedDaily.quota.remainingToday).toBe(0);
    }

    now = Date.UTC(2027, 0, 3, 0, 0, 5);
    const nextDay = limiter.tryAcquire('user-a');
    expect(nextDay.allowed).toBe(true);
    if (nextDay.allowed) nextDay.release(true);
  });

  it('enforces global daily cap and concurrent in-flight lock', () => {
    const now = Date.UTC(2027, 0, 2, 15, 0, 0);
    const limiter = new AiRateLimiter({
      dailyLimitPerUser: 5,
      globalDailyLimit: 2,
      cooldownMs: 0,
      nowFn: () => now,
    });

    const active = limiter.tryAcquire('user-1');
    expect(active.allowed).toBe(true);

    const concurrent = limiter.tryAcquire('user-1');
    expect(concurrent.allowed).toBe(false);
    if (!concurrent.allowed) {
      expect(concurrent.reason).toBe('in_flight');
    }
    if (active.allowed) active.release(true);

    const second = limiter.tryAcquire('user-2');
    expect(second.allowed).toBe(true);
    if (second.allowed) second.release(true);

    const third = limiter.tryAcquire('user-3');
    expect(third.allowed).toBe(false);
    if (!third.allowed) {
      expect(third.reason).toBe('global_daily_limit');
      expect(third.quota.globalRemainingToday).toBe(0);
    }
  });

  it('caches identical prompts without burning quota and expires after TTL', () => {
    let now = Date.UTC(2027, 0, 2, 18, 0, 0);
    const limiter = new AiRateLimiter({
      dailyLimitPerUser: 5,
      globalDailyLimit: 50,
      cooldownMs: 15_000,
      cacheTtlMs: 60_000,
      nowFn: () => now,
    });

    const key = buildAiCacheKey(['generate', '9:16', 'neon rocket intro', '']);
    expect(limiter.getCachedResponse(key)).toBeNull();

    limiter.setCachedResponse(key, 'VIDEO 1080x1920 "Test"');
    expect(limiter.getCachedResponse(key)).toBe('VIDEO 1080x1920 "Test"');

    now += 61_000;
    expect(limiter.getCachedResponse(key)).toBeNull();
  });
});
