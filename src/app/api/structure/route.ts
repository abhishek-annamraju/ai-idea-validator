import { NextRequest, NextResponse } from "next/server";
import {
  structureIdea,
  detectInitialAssumptions,
  detectInitialUnknowns,
} from "@/lib/ideaCapture";
import { sanitizeForExternal } from "@/lib/pii";
import type { IdeaStructure, Mode } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Structuring endpoint. Turns a raw idea description into a structured
 * interpretation — but only when the user asks for it (on "Start"), never
 * eagerly. Uses the Claude Messages API when ANTHROPIC_API_KEY is set, and
 * falls back to the transparent local heuristic otherwise. PII is stripped
 * before any external boundary.
 */
export async function POST(req: NextRequest) {
  let body: { rawInput?: string; mode?: Mode };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const raw = (body.rawInput || "").trim();
  const mode: Mode = body.mode === "hobby" || body.mode === "growth" ? body.mode : "venture";
  if (raw.length < 8) {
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

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(heuristic);
  }

  try {
    const live = await structureLive(safe, mode, heuristicStructure);
    if (!live) return NextResponse.json(heuristic);
    return NextResponse.json({ ...live, live: true, notices: heuristic.notices });
  } catch {
    return NextResponse.json(heuristic);
  }
}

const API = "https://api.anthropic.com/v1/messages";

const INSTRUCTION = `You are Nex, a warm, sharp companion helping someone investigate their idea. Read their raw description and produce a careful, structured interpretation. Respond with ONLY a JSON object (no prose, no code fences) of exactly this shape:
{
  "headline": "a short 4-9 word title in their spirit",
  "understanding": "1-2 sentences reflecting the idea back, addressed to the user as 'You' (e.g. 'You want to build…'), never 'they' or 'the user'",
  "problem": "the problem you think you're addressing, addressed as 'you', or empty string if genuinely unclear",
  "solution": "your proposed solution/approach in one line, addressed to the user (say 'your idea', never 'their idea')",
  "users": "who this might help, or empty string if unclear",
  "context": "any domain/context you inferred, or empty string",
  "motivation": "why it seems to matter to you, or empty string",
  "potentialValue": "the value it might create, or empty string",
  "potentialMetrics": ["2-5 measurable signals of success"],
  "domain": "one or two words for the field (e.g. healthcare, procurement, developer tools, general)",
  "assumptions": ["2-4 assumptions you're making, addressed to the user as 'you'"],
  "unknowns": ["3-5 open questions worth investigating, each ending in ?"]
}
Rules: ALWAYS address the user directly as "you" — never "they" or "the user". Never invent facts about the outside world. Distinguish what you said from what is inferred. If something is unclear, leave it as an empty string rather than guessing. Be concise, honest, and a little warm.`;

async function structureLive(
  raw: string,
  mode: Mode,
  fallback: IdeaStructure,
): Promise<{ structure: IdeaStructure; assumptions: string[]; unknowns: string[] } | null> {
  const res = await fetch(API, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY as string,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5",
      max_tokens: 900,
      system: `You are a careful, honest idea investigator. Mode: ${mode}.`,
      messages: [{ role: "user", content: `${INSTRUCTION}\n\nRaw idea:\n${raw}` }],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = (data.content || [])
    .filter((c) => c.type === "text" && c.text)
    .map((c) => c.text)
    .join("\n");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  let parsed: any;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const str = (v: any, d = "") => (typeof v === "string" ? v : d);
  const arr = (v: any): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
  const structure: IdeaStructure = {
    headline: str(parsed.headline, fallback.headline) || fallback.headline,
    understanding: str(parsed.understanding, fallback.understanding),
    problem: str(parsed.problem),
    solution: str(parsed.solution, fallback.solution),
    users: str(parsed.users),
    context: str(parsed.context, fallback.context),
    motivation: str(parsed.motivation),
    potentialValue: str(parsed.potentialValue),
    potentialMetrics: arr(parsed.potentialMetrics).slice(0, 5),
    domain: str(parsed.domain, fallback.domain) || fallback.domain,
  };
  if (structure.potentialMetrics.length === 0) structure.potentialMetrics = fallback.potentialMetrics;
  const assumptions = arr(parsed.assumptions).slice(0, 4);
  const unknowns = arr(parsed.unknowns).slice(0, 5);
  return {
    structure,
    assumptions: assumptions.length ? assumptions : detectFallbackAssumptions(structure),
    unknowns: unknowns.length ? unknowns : detectFallbackUnknowns(structure),
  };
}

// Local imports kept lazy-simple to avoid a circular import surprise.
function detectFallbackAssumptions(s: IdeaStructure): string[] {
  return detectInitialAssumptions(s);
}
function detectFallbackUnknowns(s: IdeaStructure): string[] {
  return detectInitialUnknowns(s);
}
