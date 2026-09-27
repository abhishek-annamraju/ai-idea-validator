import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/next";
import { databaseUrl } from "@/lib/auth/dbEnv";
import { SESSION_COOKIE, authSecret, verifySession } from "@/lib/auth/token";

/**
 * Everything is behind a login except the login page, the "Why this
 * investigator?" story (/why) and the images they need. The middleware checks
 * the session's signature and expiry (fast, no
 * database); the account endpoints also check it against the database.
 *
 * Login is on when AUTH_SECRET and a database (any of Neon's DATABASE_URL / POSTGRES_URL… variables) are
 * set. On Vercel it fails closed: if they're missing, nothing is served rather
 * than the app (and your API credits) being open to anyone with the link.
 * Locally, without them, the app runs open, as before.
 */

const PUBLIC = [/^\/login$/, /^\/(why2?|need)$/, /^\/api\/auth\/(login|logout|me|guest)$/];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const secret = authSecret();
  const hasDb = Boolean(databaseUrl());

  if (!secret || !hasDb) {
    if (!process.env.VERCEL) return NextResponse.next();
    const missing = [!secret && "AUTH_SECRET (32+ random characters)", !hasDb && "a Postgres database (connect Neon under Storage)"].filter(Boolean).join(" and ");
    const why = `Login isn't set up yet: add ${missing} in Vercel, then redeploy.`;
    return isApi ? NextResponse.json({ error: why }, { status: 503 }) : new NextResponse(why, { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value, secret);
  if (PUBLIC.some((p) => p.test(pathname))) {
    // Already signed in: the login page just sends you on.
    if (session && pathname === "/login") return NextResponse.redirect(new URL(safeNext(req.nextUrl.searchParams.get("next")), req.url));
    return NextResponse.next();
  }
  // The admin area is hidden: anyone but an admin just sees "not found".
  if (/^\/(admin|api\/admin)(\/|$)/.test(pathname) && session?.role !== "admin") {
    return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  if (session) return NextResponse.next();

  if (isApi) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const login = new URL("/login", req.url);
  if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|buddies/|customers/|nex/|scenes/).*)"],
};
