import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { PASSWORD_MIN } from "./rules";

/**
 * Passwords are stored as scrypt hashes (`scrypt$N$r$p$salt$hash`), never in
 * plain text. Verification is constant-time.
 */

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

function derive(password: string, salt: Buffer, n = N, r = R, p = P): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEYLEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const key = await derive(password, Buffer.from(salt, "base64"), Number(n), Number(r), Number(p));
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** A hash to check against when the username doesn't exist, so timing doesn't reveal which usernames do. */
let dummy: Promise<string> | null = null;
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword(randomBytes(12).toString("hex"));
  return dummy;
}

export { PASSWORD_MIN };

/** Why a new password isn't acceptable, or null if it's fine. */
export function passwordProblem(password: string, username?: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > 200) return "That's too long (200 characters at most).";
  if (username && password.toLowerCase().includes(username.toLowerCase())) return "Don't put your username in your password.";
  return null;
}

/** A strong generated password that's easy to read out: 4 groups of 4 (80 random bits), e.g. "k7mq-x9dp-4hfa-tn3w". */
export function generatePassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz123456789"; // 32 characters, no l/o/0/i
  const bytes = randomBytes(16);
  const chars = Array.from(bytes, (b) => alphabet[b % 32]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

export const USERNAME_RULE = "3–32 characters: letters, numbers, dots, dashes or underscores.";

/** Usernames are case-insensitive: stored lowercased. Null if not a valid username. */
export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const u = raw.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(u) ? u : null;
}
