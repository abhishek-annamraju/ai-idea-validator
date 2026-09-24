import { NextRequest, NextResponse } from "next/server";
import { runResearch } from "@/lib/research/webSearch";
import { sanitizeForExternal } from "@/lib/pii";
import { withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Research endpoint. Returns real, citable sources — or an honest "unavailable"
 * result. It never invents evidence. PII is stripped from the query before it
 * reaches any external search system.
 */
async function handle(req: NextRequest) {
  let body: { query?: string; depth?: "quick" | "deep" };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const rawQuery = (body.query || "").trim();
  if (!rawQuery) {
    return NextResponse.json({ error: "Missing query" }, { status: 400 });
  }

  const { safe, removed } = sanitizeForExternal(rawQuery);
  const result = await runResearch(safe, body.depth === "deep" ? "deep" : "quick");
  if (removed.length) {
    result.notice = [result.notice, `Removed before search: ${removed.join(", ")}.`]
      .filter(Boolean)
      .join(" ");
  }
  return NextResponse.json(result);
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "web-research", () => handle(req));
}
