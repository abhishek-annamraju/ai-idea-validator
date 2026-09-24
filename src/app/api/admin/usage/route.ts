import { NextRequest, NextResponse } from "next/server";
import { checkSession } from "@/lib/auth/session";
import { parseRange, usageReport } from "@/lib/usage/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Token usage for /admin. Admins only; everyone else gets a plain 404 (the page
 * is hidden). The middleware has already checked the session is an admin's, so
 * when the database check fails here, say why: that person is the admin.
 */
export async function GET(req: NextRequest) {
  const s = await checkSession(req);
  if (!s.ok) {
    if (s.reason === "stale") {
      return NextResponse.json({ error: `Your login is out of date (${s.detail ?? "the password changed since"}). Log in again.`, relogin: true }, { status: 401 });
    }
    if (s.reason === "db_error") return NextResponse.json({ error: `Couldn't reach the database: ${s.detail ?? "unknown error"}` }, { status: 503 });
    return new NextResponse("Not found", { status: 404 });
  }
  if (s.user.role !== "admin") return new NextResponse("Not found", { status: 404 });
  try {
    return NextResponse.json(await usageReport(parseRange(req.nextUrl.searchParams.get("range"))));
  } catch (err) {
    console.warn(`[usage] report failed: ${(err as Error)?.message ?? "unknown error"}`);
    return NextResponse.json({ error: "Couldn't read the usage data." }, { status: 500 });
  }
}
