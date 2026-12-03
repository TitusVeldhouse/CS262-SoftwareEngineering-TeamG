// Password rules for new accounts. The app shows the same rules as a
// checklist (client/src/data/password-strength.ts); keep the two in step.

const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 128;

// Passwords that meet the character rules but are still guessed first.
const COMMON_PASSWORDS = new Set([
  'password1!',
  'password123!',
  'p@ssw0rd',
  'p@ssword1',
  'passw0rd!',
  'qwerty123!',
  'welcome1!',
  'welcome123!',
  'letmein1!',
  'admin123!',
  'iloveyou1!',
  'abc123!@#',
  'abcd1234!',
  'changeme1!',
  'calvin123!',
  'calvin2026!',
  'knights123!',
]);

/**
 * Returns null when the password is acceptable, otherwise a message
 * saying what is missing.
 */
function passwordProblem(password, email = '') {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} characters`;
  }
  const missing = [];
  if (!/[A-Z]/.test(password)) missing.push('an uppercase letter');
  if (!/[a-z]/.test(password)) missing.push('a lowercase letter');
  if (!/[0-9]/.test(password)) missing.push('a number');
  if (!/[^A-Za-z0-9\s]/.test(password)) missing.push('a symbol');
  if (missing.length > 0) {
    return `Password needs ${missing.join(', ')}`;
  }
  const lower = password.toLowerCase();
  const emailName = String(email).trim().toLowerCase().split('@')[0];
  if (COMMON_PASSWORDS.has(lower) || (emailName.length >= 3 && lower.includes(emailName))) {
    return 'That password is too easy to guess; choose a different one';
  }
  return null;
}

module.exports = { passwordProblem, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH };
