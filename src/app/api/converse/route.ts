import { NextRequest, NextResponse } from "next/server";
import type { ConverseRequest, ConverseResponse } from "@/lib/conversation/contract";
import { runFallback } from "@/lib/conversation/fallback";
import { runLive } from "@/lib/conversation/live";
import { sanitizeForExternal } from "@/lib/pii";
import { claudeAvailable } from "@/lib/ai/claude";
import { tagUsage, withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Conversation endpoint. Uses the live model when configured, otherwise the
 * honest local engine. All user-authored text is re-sanitised for PII here
 * before it can reach any external model — a defence-in-depth boundary even
 * though the client also redacts.
 */
async function handle(req: NextRequest) {
  let body: ConverseRequest;
  try {
    body = (await req.json()) as ConverseRequest;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!body?.personaId || !body?.action || !body?.idea) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  tagUsage({ persona: body.personaId });

  const removedKinds = new Set<string>();
  const scrub = (t: string) => {
    const { safe, removed } = sanitizeForExternal(t || "");
    removed.forEach((r) => removedKinds.add(r));
    return safe;
  };

  // Redact the snapshot and messages before any external boundary.
  const safeIdea = {
    ...body.idea,
    pitch: scrub(body.idea.pitch ?? ""),
    headline: scrub(body.idea.headline),
    understanding: scrub(body.idea.understanding),
    problem: scrub(body.idea.problem),
    solution: scrub(body.idea.solution),
    users: scrub(body.idea.users),
    openUnknowns: (body.idea.openUnknowns || []).map(scrub),
    openAssumptions: (body.idea.openAssumptions || []).map(scrub),
    knowledge: typeof body.idea.knowledge === "string" ? scrub(body.idea.knowledge.slice(0, 8000)) : undefined,
    hasResearch: body.idea.hasResearch === true,
    sme:
      body.idea.sme && typeof body.idea.sme.role === "string"
        ? { role: scrub(body.idea.sme.role.slice(0, 120)), experience: scrub(String(body.idea.sme.experience ?? "").slice(0, 200)) }
        : undefined,
  };
  const safeMessages = (body.messages || []).map((m) => ({
    ...m,
    content: m.role === "user" ? scrub(m.content) : m.content,
  }));

  const safeReq: ConverseRequest = {
    ...body,
    idea: safeIdea,
    messages: safeMessages,
  };

  const hasKey = claudeAvailable();
  let response: ConverseResponse;
  try {
    response = hasKey ? await runLive(safeReq) : runFallback(safeReq);
  } catch {
    response = runFallback(safeReq);
  }

  if (removedKinds.size > 0) {
    response.notices = [
      ...(response.notices || []),
      `Protected before leaving your device: ${[...removedKinds].join(", ")}.`,
    ];
  }

  return NextResponse.json(response);
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "conversation", () => handle(req));
}
