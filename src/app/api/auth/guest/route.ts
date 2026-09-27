import { NextRequest, NextResponse } from "next/server";
import { AccountError, createGuest } from "@/lib/auth/accounts";
import { authConfigured, isJson, startSession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Continue as a guest: a name, no password. */
export async function POST(req: NextRequest) {
  if (!authConfigured()) return NextResponse.json({ error: "Login isn't set up on this server." }, { status: 503 });
  if (!isJson(req)) return NextResponse.json({ error: "Expected JSON." }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
  try {
    const user = await createGuest(body?.name);
    return startSession(NextResponse.json({ username: user.username, guestName: user.guestName, role: user.role }), user);
  } catch (err) {
    if (err instanceof AccountError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.warn(`[auth] guest start failed: ${(err as Error)?.message ?? "unknown error"}`);
    return NextResponse.json({ error: "Couldn't reach the accounts database. Try again in a moment." }, { status: 503 });
  }
}
