import { NextRequest, NextResponse } from "next/server";
import { AccountError, changePassword } from "@/lib/auth/accounts";
import { currentUser, isJson, startSession } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Change your own password. Your other sessions end; this one continues with a fresh token. */
export async function POST(req: NextRequest) {
  if (!isJson(req)) return NextResponse.json({ error: "Expected JSON." }, { status: 415 });
  const me = await currentUser(req);
  if (!me) return NextResponse.json({ error: "Please log in again." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { current?: unknown; next?: unknown } | null;
  if (typeof body?.current !== "string" || typeof body?.next !== "string") return NextResponse.json({ error: "Missing fields." }, { status: 400 });
  try {
    const user = await changePassword(me.id, body.current, body.next);
    return startSession(NextResponse.json({ ok: true }), user);
  } catch (err) {
    if (err instanceof AccountError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: "Couldn't change the password. Try again." }, { status: 500 });
  }
}
