export interface Student {
  id: string;
  username: string;
  name: string;
  email: string;
  major: string;
  passwordHash: string;
}

/** The parts of a student that are safe to send to the browser or keep in a session. */
export type PublicStudent = Omit<Student, "passwordHash">;

export interface LoginRequest {
  username: string;
  password: string;
  /** Only needed after a few failed attempts, when the server asks for a CAPTCHA. */
  captchaToken?: string;
  captchaAnswer?: string;
}

export type LoginResult =
  | { ok: true; student: PublicStudent }
  | {
      ok: false;
      error: string;
      status: 400 | 401 | 429;
      /** The next attempt must include a CAPTCHA answer. */
      captchaRequired?: boolean;
      /** Set while the username is locked out (status 429). */
      retryAfterSeconds?: number;
      /** Failed attempts left before a lockout, sent once only a few remain. */
      attemptsLeft?: number;
    };

export interface SessionPayload {
  sub: string;
  username: string;
  name: string;
  major: string;
}

/** What the sign-up form sends to create an account with a CollegePlanet-only password. */
export interface SignupRequest {
  name: string;
  email: string;
  username: string;
  major: string;
  password: string;
  confirmPassword: string;
  /** The student confirmed this is a new password, not their NinerNET/school password. */
  newPasswordConfirmed: boolean;
  captchaToken: string;
  captchaAnswer: string;
}

/**
 * Firestore collections for login security (Sprint 3). The server reaches them with the
 * Admin SDK only; firestore.rules deny every client read and write.
 *
 *   accounts/{username}        AccountDoc       login credentials (bcrypt hash only)
 *   loginAttempts/{username}   LoginAttemptDoc  failed-attempt counter and lockout
 *   captchaUsed/{challengeId}  CaptchaUsedDoc   CAPTCHA challenges already answered (no replays)
 */
export const SECURITY_COLLECTIONS = {
  accounts: "accounts",
  loginAttempts: "loginAttempts",
  captchaUsed: "captchaUsed",
} as const;

/** Stored at accounts/{username}, keyed by the lowercase username so usernames are unique. */
export interface AccountDoc {
  /** The student's id, also the id of their users/{uid} profile. */
  uid: string;
  username: string;
  email: string;
  name: string;
  major: string;
  /** bcrypt hash of the CollegePlanet password. The password itself is never stored. */
  passwordHash: string;
  /** Milliseconds since 1970 (UTC). */
  createdAt: number;
  passwordChangedAt: number;
}

/** Stored at loginAttempts/{username}. Deleted after a successful login. */
export interface LoginAttemptDoc {
  /** Failed attempts in the current window. */
  failures: number;
  /** When the current window started (ms). */
  windowStart: number;
  /** The username is locked until this time (ms); 0 when not locked. */
  lockedUntil: number;
  /** Lockouts since the last successful login; each one doubles the next lockout. */
  lockouts: number;
}

export interface CaptchaUsedDoc {
  usedAt: number;
  expiresAt: Date;
}
