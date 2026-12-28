export interface RateLimitCheckResult {
  allowed: boolean;
  attemptsUsed: number;
  maxAttempts: number;
  retryAfterSeconds: number;
  triggerBucket?: 'account' | 'ip';
}

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MS = 60_000;

/**
 * Atomic rolling-window rate limiter tracking both normalized account identifier
 * and client IP address. Prevents IP rotation from bypassing account limits and
 * never permanently locks an account.
 */
export class RollingWindowRateLimiter {
  private readonly accountAttempts = new Map<string, number[]>();
  private readonly ipAttempts = new Map<string, number[]>();
  private readonly maxAccountAttempts: number;
  private readonly maxIpAttempts: number;
  private readonly windowMs: number;

  constructor(options?: {
    maxAccountAttempts?: number;
    maxIpAttempts?: number;
    windowMs?: number;
  }) {
    this.maxAccountAttempts = options?.maxAccountAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.maxIpAttempts = options?.maxIpAttempts ?? DEFAULT_MAX_ATTEMPTS * 3;
    this.windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS;
  }

  private prune(bucket: Map<string, number[]>, key: string, nowMs: number): number[] {
    const cutoff = nowMs - this.windowMs;
    const existing = bucket.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);
    if (active.length > 0) {
      bucket.set(key, active);
    } else {
      bucket.delete(key);
    }
    return active;
  }

  check(emailNormalized: string, ipAddress: string, nowMs = Date.now()): RateLimitCheckResult {
    const acctKey = `acct:${emailNormalized.trim().toLowerCase()}`;
    const ipKey = `ip:${ipAddress.trim()}`;

    const acctEvents = this.prune(this.accountAttempts, acctKey, nowMs);
    const ipEvents = this.prune(this.ipAttempts, ipKey, nowMs);

    if (acctEvents.length >= this.maxAccountAttempts) {
      const oldest = acctEvents[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      return {
        allowed: false,
        attemptsUsed: acctEvents.length,
        maxAttempts: this.maxAccountAttempts,
        retryAfterSeconds,
        triggerBucket: 'account',
      };
    }

    if (ipEvents.length >= this.maxIpAttempts) {
      const oldest = ipEvents[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      return {
        allowed: false,
        attemptsUsed: ipEvents.length,
        maxAttempts: this.maxIpAttempts,
        retryAfterSeconds,
        triggerBucket: 'ip',
      };
    }

    return {
      allowed: true,
      attemptsUsed: acctEvents.length,
      maxAttempts: this.maxAccountAttempts,
      retryAfterSeconds: 0,
    };
  }

  recordFailure(emailNormalized: string, ipAddress: string, nowMs = Date.now()): RateLimitCheckResult {
    const acctKey = `acct:${emailNormalized.trim().toLowerCase()}`;
    const ipKey = `ip:${ipAddress.trim()}`;

    const acctEvents = this.prune(this.accountAttempts, acctKey, nowMs);
    acctEvents.push(nowMs);
    this.accountAttempts.set(acctKey, acctEvents);

    const ipEvents = this.prune(this.ipAttempts, ipKey, nowMs);
    ipEvents.push(nowMs);
    this.ipAttempts.set(ipKey, ipEvents);

    if (acctEvents.length >= this.maxAccountAttempts) {
      const oldest = acctEvents[0];
      return {
        allowed: false,
        attemptsUsed: acctEvents.length,
        maxAttempts: this.maxAccountAttempts,
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000)),
        triggerBucket: 'account',
      };
    }

    return {
      allowed: true,
      attemptsUsed: acctEvents.length,
      maxAttempts: this.maxAccountAttempts,
      retryAfterSeconds: 0,
    };
  }

  clearAccount(emailNormalized: string): void {
    this.accountAttempts.delete(`acct:${emailNormalized.trim().toLowerCase()}`);
  }

  snapshot(): { trackedAccounts: number; trackedIps: number } {
    return {
      trackedAccounts: this.accountAttempts.size,
      trackedIps: this.ipAttempts.size,
    };
  }
}

export const loginRateLimiter = new RollingWindowRateLimiter({
  maxAccountAttempts: 5,
  maxIpAttempts: 15,
  windowMs: 60_000,
});

export const resendEmailLimiter = new RollingWindowRateLimiter({
  maxAccountAttempts: 3,
  maxIpAttempts: 10,
  windowMs: 60_000 * 5,
});

export const passwordResetLimiter = new RollingWindowRateLimiter({
  maxAccountAttempts: 3,
  maxIpAttempts: 10,
  windowMs: 60_000 * 5,
});
