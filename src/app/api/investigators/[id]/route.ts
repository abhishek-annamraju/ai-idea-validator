import { NextRequest, NextResponse } from "next/server";
import { deleteInvestigator, saveInvestigator } from "@/lib/ideas/investigatorStore";
import { failure, jsonBody, signedIn } from "@/lib/ideas/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Save one investigator (last save wins). */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    await saveInvestigator(s.user.id, params.id, await jsonBody(req));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failure(err, "save that investigator");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    await deleteInvestigator(s.user.id, params.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failure(err, "delete that investigator");
  }
}
