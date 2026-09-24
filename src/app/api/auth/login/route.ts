import { NextRequest, NextResponse } from "next/server";
import { login } from "@/lib/auth/accounts";
import { authConfigured, isJson, startSession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!authConfigured()) return NextResponse.json({ error: "Login isn't set up on this server." }, { status: 503 });
  if (!isJson(req)) return NextResponse.json({ error: "Expected JSON." }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
  try {
    const result = await login(body?.username, body?.password);
    if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status });
    return startSession(NextResponse.json({ username: result.user.username, role: result.user.role }), result.user);
  } catch (err) {
    console.warn(`[auth] login failed: ${(err as Error)?.message ?? "unknown error"}`);
    return NextResponse.json({ error: "Couldn't reach the accounts database. Try again in a moment." }, { status: 503 });
  }
}
