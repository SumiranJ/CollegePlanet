import { COMMON_PASSWORDS } from "@/lib/security/commonPasswords";

/**
 * Rules for the CollegePlanet password a student creates at sign-up (Sprint 3).
 *
 * The password is specific to CollegePlanet: students never type their NinerNET/school password
 * here. We can't see their school password, so the app (1) asks them to confirm it is new,
 * (2) rejects passwords built from their username, school email or the words "uncc"/"niner",
 * and (3) rejects the most common passwords.
 *
 * Shared by the sign-up form (browser) and the sign-up API (server), so it must not import
 * server-only code.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export interface PasswordContext {
  username?: string;
  email?: string;
  name?: string;
}

export interface PasswordRule {
  id: string;
  label: string;
  passes: boolean;
}

// Words that suggest the student reused a school password or picked something easy to guess.
const BLOCKED_WORDS = ["collegeplanet", "uncc", "ninernet", "niner", "charlotte", "password"];

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Parts of the student's identity that must not appear inside the password. */
function personalWords(ctx: PasswordContext): string[] {
  const words = [ctx.username ?? "", (ctx.email ?? "").split("@")[0], ...(ctx.name ?? "").split(/\s+/)];
  return words.map(normalize).filter((w) => w.length >= 3);
}

/** Every rule with whether it passes, in the order the sign-up form lists them. */
export function checkPasswordRules(password: string, ctx: PasswordContext = {}): PasswordRule[] {
  const flat = normalize(password);
  const personal = personalWords(ctx);
  return [
    { id: "length", label: `At least ${PASSWORD_MIN_LENGTH} characters`, passes: password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH },
    { id: "upper", label: "An uppercase letter", passes: /[A-Z]/.test(password) },
    { id: "lower", label: "A lowercase letter", passes: /[a-z]/.test(password) },
    { id: "number", label: "A number", passes: /[0-9]/.test(password) },
    { id: "symbol", label: "A symbol, like ! ? # or -", passes: /[^A-Za-z0-9]/.test(password) },
    {
      id: "personal",
      label: "Doesn't contain your username, email or name",
      passes: password.length > 0 && !personal.some((w) => flat.includes(w)),
    },
    {
      id: "common",
      label: "Isn't a common password or a school word (UNCC, Niner, password…)",
      passes:
        password.length > 0 &&
        !COMMON_PASSWORDS.has(password.toLowerCase()) &&
        !COMMON_PASSWORDS.has(flat) &&
        !BLOCKED_WORDS.some((w) => flat.includes(w)) &&
        !/(.)\1{3,}/.test(password),
    },
  ];
}

/** The first rule the password breaks as a sentence, or null when it passes them all. */
export function validateNewPassword(password: string, ctx: PasswordContext = {}): string | null {
  if (!password) return "Create a password.";
  if (password.length > PASSWORD_MAX_LENGTH) return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  const failed = checkPasswordRules(password, ctx).find((r) => !r.passes);
  if (!failed) return null;
  switch (failed.id) {
    case "length":
      return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
    case "upper":
      return "Add an uppercase letter.";
    case "lower":
      return "Add a lowercase letter.";
    case "number":
      return "Add a number.";
    case "symbol":
      return "Add a symbol, like ! ? # or -.";
    case "personal":
      return "Don't use your username, email or name in your password.";
    default:
      return "That password is too common or uses a school word. Make up a new one just for CollegePlanet.";
  }
}

/** 0 (empty) to 4 (strong), for the strength bar on the sign-up form. */
export function passwordStrength(password: string, ctx: PasswordContext = {}): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0;
  const passed = checkPasswordRules(password, ctx).filter((r) => r.passes).length;
  if (passed < 5) return 1;
  if (passed < 7) return 2;
  return password.length >= 16 ? 4 : 3;
}
