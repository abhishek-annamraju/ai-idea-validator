import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { PASSWORD_MIN, dummyHash, generatePassword, hashPassword, normalizeUsername, passwordProblem, verifyPassword } from "./password";
import type { Role } from "./token";

/**
 * Invite-only accounts. There's no sign-up: the owner's admin account comes
 * from ADMIN_USERNAME / ADMIN_PASSWORD (see envAdmin), and admins add everyone
 * else. Five wrong passwords lock an account
 * for 15 minutes.
 */

export interface User {
  id: number;
  username: string;
  role: Role;
  tokenVersion: number;
  createdAt: string;
  lastLoginAt: string | null;
  /** A guest: the name they gave (no password; they can't log back in). */
  guestName?: string | null;
}

export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;

function toUser(r: Record<string, unknown>): User {
  return {
    id: Number(r.id),
    username: String(r.username),
    role: r.role === "admin" ? "admin" : "member",
    tokenVersion: Number(r.token_version),
    createdAt: new Date(r.created_at as string).toISOString(),
    lastLoginAt: r.last_login_at ? new Date(r.last_login_at as string).toISOString() : null,
    guestName: typeof r.guest_name === "string" && r.guest_name ? r.guest_name : null,
  };
}

/** How a person shows up for the admin: their username, or "Priya (guest)". */
export function displayName(u: Pick<User, "username" | "guestName">): string {
  return u.guestName ? `${u.guestName} (guest)` : u.username;
}

/** A guest's name, as typed: letters, spaces and a little punctuation, 1–40 characters. */
export function cleanGuestName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return t.length >= 1 ? t : null;
}

/**
 * A guest: just a name, no password. They get their own account row (so their
 * ideas, usage and feedback are theirs), with a password hash nothing can
 * match, so a guest session can't be logged back into once it ends.
 */
export async function createGuest(rawName: unknown): Promise<User> {
  const name = cleanGuestName(rawName);
  if (!name) throw new AccountError("Tell us your name to continue as a guest.");
  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "").slice(0, 14) || "guest";
  const q = await db();
  for (let i = 0; i < 5; i++) {
    const username = `guest-${slug}-${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`;
    const rows = await q(
      "insert into app_users (username, password_hash, role, guest_name, last_login_at) values ($1, 'guest:no-password', 'member', $2, now()) on conflict (username) do nothing returning *",
      [username, name],
    );
    if (rows.length) return toUser(rows[0]);
  }
  throw new AccountError("Couldn't start a guest session. Try again.", 503);
}

export async function userById(id: number): Promise<User | null> {
  const q = await db();
  const [r] = await q("select * from app_users where id = $1", [id]);
  return r ? toUser(r) : null;
}

export async function listUsers(): Promise<User[]> {
  const q = await db();
  return (await q("select * from app_users order by role, username")).map(toUser);
}

export class AccountError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export async function createUser(rawUsername: unknown, password: string | undefined, role: Role = "member"): Promise<{ user: User; password: string; generated: boolean }> {
  const username = normalizeUsername(rawUsername);
  if (!username) throw new AccountError("Usernames are 3–32 characters: letters, numbers, dots, dashes or underscores.");
  const generated = !password;
  const pw = password || generatePassword();
  const problem = passwordProblem(pw, username);
  if (problem) throw new AccountError(problem);
  const q = await db();
  const rows = await q(
    "insert into app_users (username, password_hash, role) values ($1, $2, $3) on conflict (username) do nothing returning *",
    [username, await hashPassword(pw), role],
  );
  if (!rows.length) throw new AccountError("That username is taken.", 409);
  return { user: toUser(rows[0]), password: pw, generated };
}

/** An env value as typed into Vercel: surrounding spaces, newlines and quotes don't count. */
function envValue(name: string): string {
  return (process.env[name] ?? "").trim().replace(/^(["'])(.*)\1$/s, "$2");
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * The owner's admin login from ADMIN_USERNAME / ADMIN_PASSWORD. While both are
 * set, exactly those credentials always work: the first time they create the
 * admin account, and if the password in Vercel has changed since, the stored
 * one is updated to match (so a first try with an older value can't lock you
 * out). Remove ADMIN_PASSWORD once you're in and manage passwords at /account.
 */
async function envAdmin(username: string, password: string): Promise<void> {
  const envUser = normalizeUsername(envValue("ADMIN_USERNAME"));
  const envPass = envValue("ADMIN_PASSWORD");
  if (!envUser || !envPass || envUser !== username) return;
  if (envPass.length < PASSWORD_MIN) {
    console.warn(`[auth] ADMIN_PASSWORD is shorter than ${PASSWORD_MIN} characters, so it can't be used to log in.`);
    return;
  }
  if (!sameText(password, envPass)) return;
  const q = await db();
  const [r] = await q("select id, password_hash, role from app_users where username = $1", [envUser]);
  if (!r) {
    await q("insert into app_users (username, password_hash, role) values ($1, $2, 'admin') on conflict (username) do nothing", [
      envUser,
      await hashPassword(envPass),
    ]);
    return;
  }
  const current = await verifyPassword(envPass, String(r.password_hash));
  if (!current) {
    // Only if nobody else just did it: two logins at once must not bump the version twice
    // (the browser would keep the older session and be logged straight out).
    await q(
      `update app_users set role = 'admin', failed_attempts = 0, locked_until = null, password_hash = $2, token_version = token_version + 1
       where id = $1 and password_hash = $3`,
      [r.id, await hashPassword(envPass), r.password_hash],
    );
  } else if (r.role !== "admin") {
    await q("update app_users set role = 'admin', failed_attempts = 0, locked_until = null where id = $1", [r.id]);
  } else {
    await q("update app_users set failed_attempts = 0, locked_until = null where id = $1", [r.id]);
  }
}

export type LoginResult = { ok: true; user: User } | { ok: false; status: 401 | 429; message: string };

export async function login(rawUsername: unknown, password: unknown): Promise<LoginResult> {
  const wrong: LoginResult = { ok: false, status: 401, message: "That username and password don't match." };
  const username = normalizeUsername(rawUsername);
  if (!username || typeof password !== "string" || !password || password.length > 200) {
    await verifyPassword("x", await dummyHash());
    return wrong;
  }
  await envAdmin(username, password);
  const q = await db();
  const [r] = await q("select *, (locked_until is not null and locked_until > now()) as locked from app_users where username = $1", [username]);
  if (!r) {
    await verifyPassword(password, await dummyHash());
    return wrong;
  }
  if (r.locked) {
    return { ok: false, status: 429, message: `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.` };
  }
  if (!(await verifyPassword(password, String(r.password_hash)))) {
    await q(
      `update app_users set
         failed_attempts = case when failed_attempts + 1 >= $2 then 0 else failed_attempts + 1 end,
         locked_until = case when failed_attempts + 1 >= $2 then now() + ($3 || ' minutes')::interval else locked_until end
       where id = $1`,
      [r.id, MAX_ATTEMPTS, String(LOCK_MINUTES)],
    );
    return wrong;
  }
  const [fresh] = await q("update app_users set failed_attempts = 0, locked_until = null, last_login_at = now() where id = $1 returning *", [r.id]);
  return { ok: true, user: toUser(fresh) };
}

/** Change a password (yours, after checking the current one). Ends your other sessions. */
export async function changePassword(userId: number, current: string, next: string): Promise<User> {
  const q = await db();
  const [r] = await q("select * from app_users where id = $1", [userId]);
  if (!r) throw new AccountError("Your account no longer exists.", 401);
  if (!(await verifyPassword(current, String(r.password_hash)))) throw new AccountError("Your current password isn't right.", 403);
  const problem = passwordProblem(next, String(r.username));
  if (problem) throw new AccountError(problem);
  const [fresh] = await q("update app_users set password_hash = $2, token_version = token_version + 1 where id = $1 returning *", [
    userId,
    await hashPassword(next),
  ]);
  return toUser(fresh);
}

/** An admin resets someone's password: a new generated one, shown once; their sessions end. */
export async function resetPassword(userId: number): Promise<{ user: User; password: string }> {
  const q = await db();
  const password = generatePassword();
  const [r] = await q(
    "update app_users set password_hash = $2, token_version = token_version + 1, failed_attempts = 0, locked_until = null where id = $1 returning *",
    [userId, await hashPassword(password)],
  );
  if (!r) throw new AccountError("No such user.", 404);
  return { user: toUser(r), password };
}

/** Remove a user (never yourself, never the last admin). */
export async function removeUser(userId: number, byUserId: number): Promise<void> {
  if (userId === byUserId) throw new AccountError("You can't remove yourself.");
  const q = await db();
  const [target] = await q("select * from app_users where id = $1", [userId]);
  if (!target) throw new AccountError("No such user.", 404);
  if (target.role === "admin") {
    const [{ n }] = await q("select count(*)::int as n from app_users where role = 'admin'");
    if (Number(n) <= 1) throw new AccountError("You can't remove the last admin.");
  }
  await q("delete from app_users where id = $1", [userId]);
}
