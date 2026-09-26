import { NextRequest, NextResponse } from "next/server";
import { loadInvestigators } from "@/lib/ideas/investigatorStore";
import { failure, signedIn } from "@/lib/ideas/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Your investigator library. */
export async function GET(req: NextRequest) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    return NextResponse.json({ investigators: await loadInvestigators(s.user.id) }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return failure(err, "load your investigators");
  }
}
