import { NextRequest, NextResponse } from "next/server";
import { importIdeas } from "@/lib/ideas/serverStore";
import { failure, jsonBody, signedIn } from "@/lib/ideas/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Add ideas from this browser's old storage or a backup; never overwrites what's saved. */
export async function POST(req: NextRequest) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    const body = (await jsonBody(req)) as { ideas?: unknown; order?: unknown };
    return NextResponse.json(await importIdeas(s.user.id, body?.ideas, body?.order));
  } catch (err) {
    return failure(err, "import those ideas");
  }
}
