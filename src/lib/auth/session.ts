import { NextResponse, type NextRequest } from "next/server";
import { userById, type User } from "./accounts";
import { databaseUrl } from "./db";
import { SESSION_COOKIE, SESSION_DAYS, USER_COOKIE, authSecret, signSession, verifySession } from "./token";

/** Login is on when there's a secret to sign sessions with and a database to keep accounts in. */
export function authConfigured(): boolean {
  return Boolean(authSecret() && databaseUrl());
}

/** The signed-in user, checked against the database (so a removed user or a changed password ends the session). */
export async function currentUser(req: NextRequest): Promise<User | null> {
  const r = await checkSession(req);
  return r.ok ? r.user : null;
}

export type SessionCheck =
  | { ok: true; user: User }
  | { ok: false; reason: "not_configured" | "no_session" | "stale" | "db_error"; detail?: string };

/** Like currentUser, but says why not (for pages that should explain it). */
export async function checkSession(req: NextRequest): Promise<SessionCheck> {
  const secret = authSecret();
  if (!secret || !databaseUrl()) return { ok: false, reason: "not_configured" };
  const claims = await verifySession(req.cookies.get(SESSION_COOKIE)?.value, secret);
  if (!claims) return { ok: false, reason: "no_session" };
  let user: User | null;
  try {
    user = await userById(claims.uid);
  } catch (err) {
    console.warn(`[auth] session check failed: ${(err as Error)?.message ?? "unknown error"}`);
    return { ok: false, reason: "db_error", detail: (err as Error)?.message };
  }
  // Removed, or the password changed since this login.
  if (!user) return { ok: false, reason: "stale", detail: `account #${claims.uid} (${claims.u}) isn't in the database` };
  if (user.tokenVersion !== claims.v) {
    const detail = `this login is version ${String(claims.v)}, the account is on ${String(user.tokenVersion)}`;
    console.warn(`[auth] stale session for ${claims.u}: ${detail}`);
    return { ok: false, reason: "stale", detail };
  }
  return { ok: true, user };
}

const secure = () => process.env.NODE_ENV === "production" && process.env.AUTH_INSECURE_COOKIES !== "1";

export async function startSession(res: NextResponse, user: User): Promise<NextResponse> {
  const sid = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const token = await signSession({ uid: user.id, u: user.username, role: user.role, v: user.tokenVersion, sid }, authSecret()!);
  const maxAge = SESSION_DAYS * 86400;
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge });
  // Readable by the page: tells it you're logged in (so ideas load from your account).
  res.cookies.set(USER_COOKIE, user.username, { httpOnly: false, secure: secure(), sameSite: "lax", path: "/", maxAge });
  return res;
}

export function endSession(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge: 0 });
  res.cookies.set(USER_COOKIE, "", { httpOnly: false, secure: secure(), sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}

/** Auth endpoints only take JSON: a cross-site form can't send it without a preflight, which blocks CSRF. */
export function isJson(req: NextRequest): boolean {
  return (req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json");
}
