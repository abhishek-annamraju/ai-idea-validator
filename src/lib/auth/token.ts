/**
 * Signed session tokens. A token is `<claims>.<signature>`, both base64url,
 * signed with HMAC-SHA256 over AUTH_SECRET. It uses Web Crypto only, so the
 * same code verifies it in the middleware (edge) and in API routes (node).
 */

export const SESSION_COOKIE = "ei_session";
/** Not a credential: just who's signed in, so the browser can keep each person's ideas apart. */
export const USER_COOKIE = "ei_user";
export const SESSION_DAYS = 14;

export type Role = "admin" | "member";

export interface SessionClaims {
  /** User id. */
  uid: number;
  /** Username. */
  u: string;
  role: Role;
  /** The user's token version: changing a password or removing a user bumps it, which ends old sessions. */
  v: number;
  /** Expiry, seconds since epoch. */
  exp: number;
  /** This login session (for usage statistics). */
  sid?: string;
}

export function authSecret(): string | null {
  const s = process.env.AUTH_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function signSession(claims: Omit<SessionClaims, "exp">, secret: string, now = Date.now()): Promise<string> {
  const full: SessionClaims = { ...claims, exp: Math.floor(now / 1000) + SESSION_DAYS * 86400 };
  const body = b64url(enc.encode(JSON.stringify(full)));
  return `${body}.${b64url(await hmac(secret, body))}`;
}

export async function verifySession(token: string | undefined, secret: string, now = Date.now()): Promise<SessionClaims | null> {
  if (!token) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  try {
    if (!sameBytes(fromB64url(sig), await hmac(secret, body))) return null;
    const c = JSON.parse(new TextDecoder().decode(fromB64url(body))) as SessionClaims;
    if (typeof c.uid !== "number" || typeof c.u !== "string" || (c.role !== "admin" && c.role !== "member") || typeof c.v !== "number") return null;
    if (typeof c.exp !== "number" || c.exp * 1000 <= now) return null;
    return c;
  } catch {
    return null;
  }
}
