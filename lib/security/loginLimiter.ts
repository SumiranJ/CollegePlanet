import type { Firestore } from "firebase-admin/firestore";
import { SECURITY_COLLECTIONS, type LoginAttemptDoc } from "@/types/auth";

/**
 * Brute-force protection for student login (Sprint 3).
 *
 * Failed attempts are counted per username in Firestore, so the limit holds across browser
 * tabs, server restarts and every server instance. Unknown usernames are counted too, so the
 * responses don't reveal which usernames exist.
 *
 * - After CAPTCHA_AFTER failures, every attempt needs a CAPTCHA answer.
 * - After MAX_FAILURES failures within WINDOW_MS, the username is locked for LOCK_MS.
 *   Each further lockout before a successful login doubles, up to MAX_LOCK_MS.
 * - A successful login clears the record.
 */
export const LOGIN_LIMITS = {
  captchaAfter: 3,
  maxFailures: 5,
  windowMs: 15 * 60 * 1000,
  lockMs: 15 * 60 * 1000,
  maxLockMs: 60 * 60 * 1000,
} as const;

export interface LoginStatus {
  locked: boolean;
  /** Seconds until the lockout ends; 0 when not locked. */
  retryAfterSeconds: number;
  failures: number;
  /** Failed attempts left before a lockout. */
  attemptsLeft: number;
  captchaRequired: boolean;
}

const EMPTY: LoginAttemptDoc = { failures: 0, windowStart: 0, lockedUntil: 0, lockouts: 0 };

export class LoginLimiter {
  constructor(
    private readonly db: Firestore,
    private readonly now: () => number = Date.now,
  ) {}

  private ref(username: string) {
    // Usernames are validated before they get here; the fallback keeps odd input in one bucket.
    const key = username.trim().toLowerCase() || "_empty";
    return this.db.collection(SECURITY_COLLECTIONS.loginAttempts).doc(key);
  }

  /** Applies the time rules: an expired lockout or window resets the failure count. */
  private current(doc: LoginAttemptDoc | undefined): LoginAttemptDoc {
    const d = { ...EMPTY, ...doc };
    const now = this.now();
    if (d.lockedUntil && d.lockedUntil <= now) return { ...d, failures: 0, windowStart: 0, lockedUntil: 0 };
    if (!d.lockedUntil && d.windowStart && now - d.windowStart > LOGIN_LIMITS.windowMs) return { ...d, failures: 0, windowStart: 0 };
    return d;
  }

  private toStatus(d: LoginAttemptDoc): LoginStatus {
    const now = this.now();
    const locked = d.lockedUntil > now;
    return {
      locked,
      retryAfterSeconds: locked ? Math.ceil((d.lockedUntil - now) / 1000) : 0,
      failures: d.failures,
      attemptsLeft: Math.max(0, LOGIN_LIMITS.maxFailures - d.failures),
      captchaRequired: d.failures >= LOGIN_LIMITS.captchaAfter || d.lockouts > 0,
    };
  }

  /** Whether this username may try to log in now, and whether it needs a CAPTCHA. */
  async check(username: string): Promise<LoginStatus> {
    const snap = await this.ref(username).get();
    return this.toStatus(this.current(snap.data() as LoginAttemptDoc | undefined));
  }

  /** Counts a wrong password. Returns the new status, locked when this was one too many. */
  async recordFailure(username: string): Promise<LoginStatus> {
    const ref = this.ref(username);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const d = this.current(snap.data() as LoginAttemptDoc | undefined);
      const now = this.now();
      const next: LoginAttemptDoc = { ...d, failures: d.failures + 1, windowStart: d.windowStart || now };
      if (next.failures >= LOGIN_LIMITS.maxFailures) {
        const lockMs = Math.min(LOGIN_LIMITS.lockMs * 2 ** d.lockouts, LOGIN_LIMITS.maxLockMs);
        next.lockedUntil = now + lockMs;
        next.lockouts = d.lockouts + 1;
      }
      tx.set(ref, next);
      return this.toStatus(next);
    });
  }

  /** Clears the record after a correct password. */
  async recordSuccess(username: string): Promise<void> {
    await this.ref(username).delete();
  }
}
