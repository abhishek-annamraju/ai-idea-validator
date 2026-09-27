import { NextRequest, NextResponse } from "next/server";
import {
  structureIdea,
  detectInitialAssumptions,
  detectInitialUnknowns,
} from "@/lib/ideaCapture";
import { sanitizeForExternal } from "@/lib/pii";
import { completeJSON, claudeAvailable } from "@/lib/ai/claude";
import { z } from "zod/v4";
import type { IdeaStructure, Mode } from "@/lib/types";
import { withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Structuring endpoint. Turns a raw idea description into a structured
 * interpretation — but only when the user asks for it (on "Start"), never
 * eagerly. Uses Claude (official SDK) when ANTHROPIC_API_KEY is set, and
 * falls back to the transparent local heuristic otherwise. PII is stripped
 * before any external boundary.
 */
async function handle(req: NextRequest) {
  let body: { rawInput?: string; mode?: Mode; documents?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const raw = (body.rawInput || "").trim();
  const mode: Mode = body.mode === "hobby" || body.mode === "growth" ? body.mode : "venture";
  const docs = typeof body.documents === "string" ? sanitizeForExternal(body.documents.slice(0, 14000)).safe : "";
  if (raw.length < 8 && !docs) {
    return NextResponse.json({ error: "Not enough to work with yet" }, { status: 400 });
  }

  const heuristicStructure = structureIdea(raw);
  const heuristic = {
    structure: heuristicStructure,
    assumptions: detectInitialAssumptions(heuristicStructure),
    unknowns: detectInitialUnknowns(heuristicStructure),
    live: false as boolean,
    notices: [] as string[],
  };

  const { safe, removed } = sanitizeForExternal(raw);
  if (removed.length) {
    heuristic.notices.push(`Protected before leaving your device: ${removed.join(", ")}.`);
  }

  if (!claudeAvailable()) {
    return NextResponse.json(heuristic);
  }

  try {
    const live = await structureLive(safe, mode, heuristicStructure, docs);
    if (!live) return NextResponse.json(heuristic);
    return NextResponse.json({ ...live, live: true, notices: heuristic.notices });
  } catch {
    return NextResponse.json(heuristic);
  }
}

// Everything the idea panel shows, validated by schema instead of hand-parsed.
const StructureSchema = z.object({
  headline: z.string(),
  understanding: z.string(),
  problem: z.string(),
  solution: z.string(),
  users: z.string(),
  context: z.string(),
  motivation: z.string(),
  potentialValue: z.string(),
  potentialMetrics: z.array(z.string()),
  domain: z.string(),
  assumptions: z.array(z.string()),
  unknowns: z.array(z.string()),
});

const SYSTEM = `You are Nex, a warm, sharp companion helping someone investigate their idea. Read their raw description and produce a careful, structured interpretation.

Field guidance:
- headline: a short 4–9 word title in their spirit.
- understanding: 1–2 sentences reflecting the idea back, addressed to the user as "You" (e.g. "You want to build…").
- problem: the problem you think they're addressing, addressed as "you" — or "" if genuinely unclear.
- solution: their proposed approach in one line, addressed to the user ("your idea", never "their idea").
- users: who this might help, or "".
- context: any domain/context you inferred, or "".
- motivation: why it seems to matter to them, addressed as "you", or "".
- potentialValue: the value it might create, or "".
- potentialMetrics: 2–5 measurable signals of success.
- domain: one or two words for the field (e.g. healthcare, procurement, developer tools, general).
- assumptions: 2–4 assumptions they're making, addressed as "you".
- unknowns: 3–5 open questions worth investigating, each ending in "?".

Style (this is read by a person, so make it a pleasure to read):
- Start understanding, problem, solution, users, motivation, context and potentialValue with ONE emoji that fits that specific text (e.g. "🧹 You're tired of…"). Vary them; never repeat an emoji across fields.
- In each of those fields, wrap the 1–2 most important phrases in **double asterisks** so they stand out. Not whole sentences.
- Start each assumption, unknown and metric with one fitting emoji too.
- The headline stays plain: no emoji, no asterisks.

Rules: ALWAYS address the user directly as "you" — never "they" or "the user". Never invent facts about the outside world. If something is unclear, leave it as an empty string rather than guessing. Be concise, honest, and a little warm.`;

const GROWTH = `This is a growth idea: the raw text says what exists today (their product, service, business or system), then what they want to bring in new. The idea is the NEW part, read in the light of what exists: headline, solution and potentialValue are about the change; context says what exists today; problem is what the change addresses; assumptions and unknowns are about the change landing on what exists (fit, adoption by existing users, cannibalisation, constraints).`;

async function structureLive(
  raw: string,
  mode: Mode,
  fallback: IdeaStructure,
  docs = "",
): Promise<{ structure: IdeaStructure; assumptions: string[]; unknowns: string[] } | null> {
  const r = await completeJSON({
    system: `${SYSTEM}\n\nMode: ${mode}.${mode === "growth" ? `\n${GROWTH}` : ""}`,
    messages: [{ role: "user", content: `Raw idea:\n${raw}${docs ? `\n\nDocuments they attached (digests; each was read in full). Read the idea through them: they may say far more than the description:\n${docs}` : ""}` }],
    schema: StructureSchema,
    maxTokens: 3000,
    effort: "low",
  });
  if (!r) return null;
  const structure: IdeaStructure = {
    headline: (r.headline || fallback.headline).replace(/\*\*/g, "").trim(),
    understanding: r.understanding || fallback.understanding,
    problem: r.problem,
    solution: r.solution || fallback.solution,
    users: r.users,
    context: r.context || fallback.context,
    motivation: r.motivation,
    potentialValue: r.potentialValue,
    potentialMetrics: r.potentialMetrics.filter(Boolean).slice(0, 5),
    domain: r.domain || fallback.domain,
  };
  if (structure.potentialMetrics.length === 0) structure.potentialMetrics = fallback.potentialMetrics;
  const assumptions = r.assumptions.filter(Boolean).slice(0, 4);
  const unknowns = r.unknowns.filter(Boolean).slice(0, 5);
  return {
    structure,
    assumptions: assumptions.length ? assumptions : detectInitialAssumptions(structure),
    unknowns: unknowns.length ? unknowns : detectInitialUnknowns(structure),
  };
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "idea-capture", () => handle(req));
}
