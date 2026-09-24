import { NextRequest, NextResponse } from "next/server";
import { loadIdeas } from "@/lib/ideas/serverStore";
import { failure, signedIn } from "@/lib/ideas/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** All of your ideas (with their conversations, research…), in your order. */
export async function GET(req: NextRequest) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    return NextResponse.json(await loadIdeas(s.user.id), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return failure(err, "load your ideas");
  }
}
