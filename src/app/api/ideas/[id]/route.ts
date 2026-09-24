import { NextRequest, NextResponse } from "next/server";
import { deleteIdea, saveIdea } from "@/lib/ideas/serverStore";
import { failure, jsonBody, signedIn } from "@/lib/ideas/route-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Save one idea, whole (last save wins). */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    await saveIdea(s.user.id, params.id, await jsonBody(req));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failure(err, "save that idea");
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    await deleteIdea(s.user.id, params.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failure(err, "delete that idea");
  }
}
