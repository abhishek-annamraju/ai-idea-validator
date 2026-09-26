import { NextRequest, NextResponse } from "next/server";
import { docKind, MAX_DOC_BYTES } from "@/lib/docs";
import { readDocument } from "@/lib/docs.server";
import { sanitizeForExternal } from "@/lib/pii";
import { withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * One document, read in full by its own agent: the client sends each file in
 * its own request (in parallel), so a big one never holds up the rest.
 */
async function handle(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Couldn't read that upload." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file." }, { status: 400 });
  const kind = docKind(file.name, file.type);
  if (!kind) return NextResponse.json({ error: "That file type can't be read (PDF, Word, text, CSV or an image)." }, { status: 415 });
  if (file.size > MAX_DOC_BYTES) return NextResponse.json({ error: "That file is over 4 MB." }, { status: 413 });
  const idea = sanitizeForExternal(String(form.get("idea") ?? "").slice(0, 600)).safe;
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const r = await readDocument({ name: file.name.slice(0, 120), kind, mediaType: file.type, buf, idea });
    return NextResponse.json({ kind, ...r });
  } catch {
    return NextResponse.json({ error: "Couldn't read that document." }, { status: 422 });
  }
}

export function POST(req: NextRequest) {
  return withUsage(req, "document-reader", () => handle(req));
}
