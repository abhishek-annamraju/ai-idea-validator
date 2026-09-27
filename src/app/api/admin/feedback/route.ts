import { NextRequest, NextResponse } from "next/server";
import { checkSession } from "@/lib/auth/session";
import { listFeedback } from "@/lib/feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Everyone's feedback, for /admin (admins only; others get a plain 404). */
export async function GET(req: NextRequest) {
  const s = await checkSession(req);
  if (!s.ok || s.user.role !== "admin") return new NextResponse("Not found", { status: 404 });
  try {
    return NextResponse.json({ feedback: await listFeedback() });
  } catch (err) {
    console.warn(`[feedback] list failed: ${(err as Error)?.message ?? "unknown error"}`);
    return NextResponse.json({ error: "Couldn't read the feedback." }, { status: 500 });
  }
}
