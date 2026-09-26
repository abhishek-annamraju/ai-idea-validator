import { NextRequest, NextResponse } from "next/server";
import { claudeAvailable } from "@/lib/ai/claude";
import { offlineSme, pickSmePerspective } from "@/lib/conversation/sme";
import type { IdeaSnapshot } from "@/lib/conversation/contract";
import { sanitizeForExternal } from "@/lib/pii";
import { tagUsage, withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Who the SME should be for this idea (the dynamic role), before you walk in. */
async function handle(req: NextRequest) {
  let body: { idea?: IdeaSnapshot };
  try {
    body = (await req.json()) as { idea?: IdeaSnapshot };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const i = body.idea;
  if (!i?.headline) return NextResponse.json({ error: "Missing idea" }, { status: 400 });
  tagUsage({ persona: "domain_expert", agent: "sme:pick" });
  const s = (t?: string) => sanitizeForExternal(t || "").safe;
  const idea: IdeaSnapshot = {
    mode: i.mode,
    pitch: s(i.pitch),
    headline: s(i.headline),
    understanding: s(i.understanding),
    problem: s(i.problem),
    solution: s(i.solution),
    users: s(i.users),
    domain: s(i.domain),
    openUnknowns: (i.openUnknowns ?? []).map(s),
    openAssumptions: (i.openAssumptions ?? []).map(s),
    knowledge: typeof i.knowledge === "string" ? s(i.knowledge.slice(0, 8000)) : undefined,
    documents: typeof i.documents === "string" ? s(i.documents.slice(0, 14000)) : undefined,
  };
  const sme = claudeAvailable() ? await pickSmePerspective(idea) : offlineSme(idea);
  return NextResponse.json({ sme, live: claudeAvailable() });
}

export function POST(req: NextRequest) {
  return withUsage(req, "sme", () => handle(req));
}
