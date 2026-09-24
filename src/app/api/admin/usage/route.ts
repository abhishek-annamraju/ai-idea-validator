import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { parseRange, usageReport } from "@/lib/usage/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Token usage for /admin. Admins only; everyone else gets a plain 404 (the page is hidden). */
export async function GET(req: NextRequest) {
  const me = await currentUser(req);
  if (!me || me.role !== "admin") return new NextResponse("Not found", { status: 404 });
  try {
    return NextResponse.json(await usageReport(parseRange(req.nextUrl.searchParams.get("range"))));
  } catch (err) {
    console.warn(`[usage] report failed: ${(err as Error)?.message ?? "unknown error"}`);
    return NextResponse.json({ error: "Couldn't read the usage data." }, { status: 500 });
  }
}
