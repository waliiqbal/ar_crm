import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

// No look-alike characters (0/O, 1/l/I) so the emailed password is easy to type.
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '@#$%&*';

const pick = (set) => set[crypto.randomInt(set.length)];

export function generatePassword(length = 10) {
  const all = UPPER + LOWER + DIGITS + SYMBOLS;
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

export const hashSecret = (plain) => bcrypt.hash(plain, 10);
export const checkSecret = (plain, hash) => bcrypt.compare(plain, hash);

/** Rules for passwords people choose themselves. Returns an error message or null. */
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must have at least one letter and one number.';
  return null;
}

export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('hex');
