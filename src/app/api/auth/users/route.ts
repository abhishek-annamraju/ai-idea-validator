import { NextRequest, NextResponse } from "next/server";
import { AccountError, createUser, listUsers, removeUser, resetPassword } from "@/lib/auth/accounts";
import { currentUser, isJson } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admins only: list, add, reset, remove. Passwords are never returned except a freshly generated one, once. */
async function admin(req: NextRequest) {
  const me = await currentUser(req);
  if (!me) return { error: NextResponse.json({ error: "Please log in again." }, { status: 401 }) };
  if (me.role !== "admin") return { error: NextResponse.json({ error: "Only admins can manage accounts." }, { status: 403 }) };
  return { me };
}

function fail(err: unknown) {
  if (err instanceof AccountError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.warn(`[auth] account change failed: ${(err as Error)?.message ?? "unknown error"}`);
  return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
}

const shape = (u: Awaited<ReturnType<typeof listUsers>>[number]) => ({
  id: u.id,
  username: u.username,
  role: u.role,
  createdAt: u.createdAt,
  lastLoginAt: u.lastLoginAt,
});

export async function GET(req: NextRequest) {
  const a = await admin(req);
  if (a.error) return a.error;
  try {
    return NextResponse.json({ users: (await listUsers()).map(shape), me: a.me.id });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest) {
  if (!isJson(req)) return NextResponse.json({ error: "Expected JSON." }, { status: 415 });
  const a = await admin(req);
  if (a.error) return a.error;
  const body = (await req.json().catch(() => null)) as { action?: unknown; username?: unknown; password?: unknown; role?: unknown; id?: unknown } | null;
  try {
    if (body?.action === "create") {
      const role = body.role === "admin" ? "admin" : "member";
      const password = typeof body.password === "string" && body.password ? body.password : undefined;
      const made = await createUser(body.username, password, role);
      return NextResponse.json({ user: shape(made.user), password: made.generated ? made.password : undefined });
    }
    if (body?.action === "reset" && typeof body.id === "number") {
      const r = await resetPassword(body.id);
      return NextResponse.json({ user: shape(r.user), password: r.password });
    }
    if (body?.action === "remove" && typeof body.id === "number") {
      await removeUser(body.id, a.me.id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}
