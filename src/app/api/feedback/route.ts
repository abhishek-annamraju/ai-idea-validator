import { NextRequest, NextResponse } from "next/server";
import { authConfigured, currentUser, isJson } from "@/lib/auth/session";
import { cleanEmail, parseFeedback, saveFeedback } from "@/lib/feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Log feedback on a finished discussion, with who gave it. */
export async function POST(req: NextRequest) {
  if (!isJson(req)) return NextResponse.json({ error: "Expected JSON." }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
  if (typeof body?.email === "string" && body.email.trim() && !cleanEmail(body.email)) return NextResponse.json({ error: "That email doesn't look right." }, { status: 400 });
  const f = parseFeedback(body);
  if (!f) return NextResponse.json({ error: "A rating from 1 to 5 is needed." }, { status: 400 });
  // Without a database (local development) there's nowhere to keep it: accept it quietly.
  if (!authConfigured()) return NextResponse.json({ ok: true, stored: false });
  try {
    const user = await currentUser(req);
    await saveFeedback(f, { userId: user?.id, username: user?.username, guestName: user?.guestName });
    return NextResponse.json({ ok: true, stored: true });
  } catch (err) {
    console.warn(`[feedback] couldn't save: ${(err as Error)?.message ?? "unknown error"}`);
    return NextResponse.json({ error: "Couldn't save your feedback just now." }, { status: 503 });
  }
}
