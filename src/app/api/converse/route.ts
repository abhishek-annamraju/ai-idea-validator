import { withAttachments } from "@/lib/docs";
import { NextRequest, NextResponse } from "next/server";
import type { ConverseRequest, ConverseResponse } from "@/lib/conversation/contract";
import { runFallback } from "@/lib/conversation/fallback";
import { runLive } from "@/lib/conversation/live";
import { sanitizeForExternal } from "@/lib/pii";
import { claudeAvailable } from "@/lib/ai/claude";
import { tagUsage, withUsage } from "@/lib/usage/context";
import { NOTE_KINDS } from "@/lib/types";
import { annotateNames } from "@/lib/buddies";
import { parseInvestigator, resolvePersona, type InvestigatorSpec } from "@/lib/investigators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Live replies and wrap-ups have their own budgets (70s / 60s) and fall back to the offline engine after.
export const maxDuration = 90;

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
    knowledge: typeof body.idea.knowledge === "string" ? scrub(body.idea.knowledge.slice(0, 9000)) : undefined,
    confident: Array.isArray(body.idea.confident) ? body.idea.confident.filter((c): c is string => typeof c === "string").slice(0, 4).map((c) => scrub(c.slice(0, 320))) : undefined,
    documents: typeof body.idea.documents === "string" ? scrub(body.idea.documents.slice(0, 14000)) : undefined,
    hasResearch: body.idea.hasResearch === true,
    sme:
      body.idea.sme && typeof body.idea.sme.role === "string"
        ? { role: scrub(body.idea.sme.role.slice(0, 120)), experience: scrub(String(body.idea.sme.experience ?? "").slice(0, 200)) }
        : undefined,
  };
  // Customer panel: who the three are (scrubbed like everything else), and only real call ids.
  const who = (c: unknown) => {
    const o = (c ?? {}) as { role?: unknown; situation?: unknown; detail?: unknown };
    const str = (v: unknown, n: number) => (typeof v === "string" ? scrub(v.slice(0, n)) : "");
    return { role: str(o.role, 160), situation: str(o.situation, 300), detail: str(o.detail, 240) };
  };
  const customers = body.customers ? { mira: who(body.customers.mira), asha: who(body.customers.asha), rohan: who(body.customers.rohan) } : undefined;
  const thread = body.thread === "mira" || body.thread === "asha" || body.thread === "rohan" ? body.thread : undefined;
  const safeMessages = (body.messages || []).map((m) => ({
    ...m,
    // Documents shared with a message: the persona is told what just arrived (the digests are in the idea context).
    content: m.role === "user" ? scrub(withAttachments(m.content, m.attachments?.slice(0, 3), undefined)) : m.content,
  }));

  // The Investor Team's napkin: scrubbed, clamped, and only real note kinds.
  const text = (v: unknown, n: number) => (typeof v === "string" ? scrub(v.slice(0, n)) : "");
  const table = body.table
    ? {
        // The Potential Cofounders: founder unknowns and the founder thesis, scrubbed like everything else.
        unknowns: Array.isArray(body.table.unknowns)
          ? body.table.unknowns
              .filter((u) => u && typeof u.question === "string")
              .slice(0, 12)
              .map((u) => ({
                ...u,
                question: text(u.question, 240),
                why: text(u.why, 240),
                evidence: text(u.evidence, 240),
                belief: text(u.belief, 240),
                changeMind: text(u.changeMind, 240),
                nextTest: text(u.nextTest, 240),
                confidence: u.confidence === "some" || u.confidence === "fair" ? u.confidence : ("low" as const),
                status: u.status === "answered" ? ("answered" as const) : ("open" as const),
                by: String(u.by ?? "").slice(0, 20),
              }))
          : undefined,
        thesis: body.table.thesis && typeof body.table.thesis === "object"
          ? Object.fromEntries(Object.entries(body.table.thesis).filter(([, v]) => typeof v === "string").slice(0, 20).map(([k, v]) => [k.slice(0, 20), text(v, 400)]))
          : undefined,
        pitch: typeof body.table.pitch === "string" ? scrub(body.table.pitch.slice(0, 600)) : "",
        notes: (Array.isArray(body.table.notes) ? body.table.notes : [])
          .filter((n) => n && typeof n.text === "string" && (NOTE_KINDS as string[]).includes(n.kind))
          .slice(-40)
          .map((n) => ({ ...n, text: scrub(n.text.slice(0, 400)), by: String(n.by ?? "").slice(0, 20) })),
      }
    : undefined;

  // An investigator you created: validated and clamped, and their free text scrubbed like everything else.
  const spec = body.investigator ? parseInvestigator(body.investigator) : undefined;
  const investigator: InvestigatorSpec | undefined = spec && {
    ...spec,
    who: { ...spec.who, name: scrub(spec.who.name) },
    mission: { ...spec.mission, custom: scrub(spec.mission.custom) },
    boundaries: scrub(spec.boundaries),
    pointOfView: scrub(spec.pointOfView),
    flavor: { ...spec.flavor, background: scrub(spec.flavor.background), signature: scrub(spec.flavor.signature) },
    card: spec.card && { ...spec.card, bio: scrub(spec.card.bio), openers: spec.card.openers.map(scrub), sayings: spec.card.sayings.map(scrub) },
  };

  const safeReq: ConverseRequest = {
    ...body,
    idea: safeIdea,
    messages: safeMessages,
    thread,
    customers,
    table,
    investigator,
  };

  const hasKey = claudeAvailable();
  let response: ConverseResponse;
  try {
    response = hasKey ? await runLive(safeReq) : runFallback(safeReq);
  } catch {
    response = runFallback(safeReq);
  }

  // Anyone mentioned who isn't in the scene gets a word on who they are: "Rohan (B2B customer)".
  const present = resolvePersona(safeReq.personaId, investigator)?.cast ?? [];
  if (response.messages?.length)
    response.messages = response.messages.map((m) => (m.role === "persona" ? { ...m, content: annotateNames(m.content, m.speaker ? [...present, m.speaker] : present) } : m));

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
