import bcrypt from "bcryptjs";
import type { LoginRequest, LoginResult, PublicStudent, Student } from "@/types/auth";
import { validateLoginInput } from "@/lib/validation";
import { getDb } from "@/lib/firebase/admin";
import { AccountRepository, toPublicStudent } from "@/lib/repositories/accountRepository";
import { CaptchaService } from "@/lib/security/captcha";
import { LoginLimiter, type LoginStatus } from "@/lib/security/loginLimiter";

export { validateLoginInput };

/** bcrypt work factor for new passwords (2^12 rounds). */
export const BCRYPT_ROUNDS = 12;

// Compared against when the username doesn't exist, so an unknown username takes as long to
// reject as a wrong password and the timing doesn't reveal which usernames exist.
const DUMMY_HASH = "$2a$10$z9lZ65a7u2T8JLmsi0m31.F0ZaT3Pdy/JPCXUkrkPMay/pxeY.y1O";

export function toPublic({ passwordHash: _hash, ...rest }: Student): PublicStudent {
  return rest;
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export interface AuthDeps {
  accounts: AccountRepository;
  limiter: LoginLimiter;
  captcha: CaptchaService;
}

/** The Firestore-backed services the login API uses. Tests pass their own (with a fake clock). */
export function authDeps(): AuthDeps {
  const db = getDb();
  return { accounts: new AccountRepository(db), limiter: new LoginLimiter(db), captcha: new CaptchaService(db) };
}

export function lockoutMessage(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `Too many failed attempts. For your security, login is paused for this account. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

function locked(status: LoginStatus): LoginResult {
  return { ok: false, status: 429, error: lockoutMessage(status.retryAfterSeconds), retryAfterSeconds: status.retryAfterSeconds, captchaRequired: true };
}

/**
 * Checks a login attempt (Sprint 1, with Sprint 3 security):
 *  1. the form fields are filled in,
 *  2. the username isn't locked out after too many failures,
 *  3. a CAPTCHA answer is included and correct once one is required,
 *  4. the password matches the stored bcrypt hash.
 * The same message is used for an unknown user and a wrong password.
 */
export async function authenticate(input: Partial<LoginRequest>, deps: AuthDeps = authDeps()): Promise<LoginResult> {
  const invalid = validateLoginInput(input);
  if (invalid) return { ok: false, error: invalid, status: 400 };
  const username = input.username!.trim().toLowerCase();

  const status = await deps.limiter.check(username);
  if (status.locked) return locked(status);

  if (status.captchaRequired) {
    if (!input.captchaToken || !input.captchaAnswer?.trim()) {
      return { ok: false, status: 400, captchaRequired: true, error: "Answer the math question to continue." };
    }
    if (!(await deps.captcha.verify(input.captchaToken, input.captchaAnswer))) {
      return { ok: false, status: 400, captchaRequired: true, error: "That answer to the math question wasn't right. Try the new question." };
    }
  }

  const account = await deps.accounts.findByUsername(username);
  const matches = await bcrypt.compare(input.password!, account?.passwordHash ?? DUMMY_HASH);
  if (!account || !matches) {
    const after = await deps.limiter.recordFailure(username);
    if (after.locked) return locked(after);
    return {
      ok: false,
      status: 401,
      error: "Incorrect username or password.",
      captchaRequired: after.captchaRequired,
      ...(after.attemptsLeft <= 2 ? { attemptsLeft: after.attemptsLeft } : {}),
    };
  }

  await deps.limiter.recordSuccess(username);
  return { ok: true, student: toPublicStudent(account) };
}
