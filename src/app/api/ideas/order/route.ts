import { NextRequest, NextResponse } from "next/server";
import { saveOrder } from "@/lib/ideas/serverStore";
import { failure, jsonBody, signedIn } from "@/lib/ideas/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The order your ideas are listed in (most recent first). */
export async function PUT(req: NextRequest) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    const body = (await jsonBody(req)) as { order?: unknown };
    await saveOrder(s.user.id, body?.order);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failure(err, "save the order of your ideas");
  }
}
