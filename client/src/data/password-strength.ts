// Password rules for new accounts. The server checks the same rules
// (server/passwordPolicy.js); keep the two in step.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

// Passwords that meet the character rules but are still guessed first.
const COMMON_PASSWORDS = new Set([
  "password1!",
  "password123!",
  "p@ssw0rd",
  "p@ssword1",
  "passw0rd!",
  "qwerty123!",
  "welcome1!",
  "welcome123!",
  "letmein1!",
  "admin123!",
  "iloveyou1!",
  "abc123!@#",
  "abcd1234!",
  "changeme1!",
  "calvin123!",
  "calvin2026!",
  "knights123!",
]);

export type PasswordRule = {
  id: "length" | "upper" | "lower" | "number" | "symbol" | "notCommon";
  label: string;
  met: boolean;
};

export type PasswordCheck = {
  rules: PasswordRule[];
  ok: boolean;
  /** 0 (empty) to 4 (strong), for the strength bar. */
  score: 0 | 1 | 2 | 3 | 4;
  /** Short word for the strength bar. */
  strength: "" | "Weak" | "Fair" | "Good" | "Strong";
};

function isCommon(password: string, email: string): boolean {
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) return true;
  const emailName = email.trim().toLowerCase().split("@")[0];
  return emailName.length >= 3 && lower.includes(emailName);
}

export function checkPassword(password: string, email = ""): PasswordCheck {
  const rules: PasswordRule[] = [
    {
      id: "length",
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      met:
        password.length >= PASSWORD_MIN_LENGTH &&
        password.length <= PASSWORD_MAX_LENGTH,
    },
    { id: "upper", label: "An uppercase letter", met: /[A-Z]/.test(password) },
    { id: "lower", label: "A lowercase letter", met: /[a-z]/.test(password) },
    { id: "number", label: "A number", met: /[0-9]/.test(password) },
    {
      id: "symbol",
      label: "A symbol (like ! ? # @)",
      met: /[^A-Za-z0-9\s]/.test(password),
    },
    {
      id: "notCommon",
      label: "Not a common password or your email",
      met: password.length > 0 && !isCommon(password, email),
    },
  ];

  const ok = rules.every((rule) => rule.met);
  if (!password) return { rules, ok, score: 0, strength: "" };

  const metCount = rules.filter((rule) => rule.met).length;
  let score: PasswordCheck["score"];
  if (!ok) score = metCount >= 4 ? 2 : 1;
  else score = password.length >= 12 ? 4 : 3;
  const strength = (["", "Weak", "Fair", "Good", "Strong"] as const)[score];
  return { rules, ok, score, strength };
}
