import { NextRequest, NextResponse } from "next/server";
import { claudeAvailable } from "@/lib/ai/claude";
import { offlineTrio } from "@/lib/customers";
import { pickCustomerTrio } from "@/lib/conversation/customerPick";
import type { IdeaSnapshot } from "@/lib/conversation/contract";
import { sanitizeForExternal } from "@/lib/pii";
import { tagUsage, withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Who Mira, Asha and Rohan are for this idea, before the calls connect. */
async function handle(req: NextRequest) {
  let body: { idea?: IdeaSnapshot };
  try {
    body = (await req.json()) as { idea?: IdeaSnapshot };
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const i = body.idea;
  if (!i?.headline) return NextResponse.json({ error: "Missing idea" }, { status: 400 });
  tagUsage({ persona: "end_user", agent: "customers:pick" });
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
  const customers = claudeAvailable() ? await pickCustomerTrio(idea) : offlineTrio(idea);
  return NextResponse.json({ customers, live: claudeAvailable() });
}

export function POST(req: NextRequest) {
  return withUsage(req, "customers", () => handle(req));
}
