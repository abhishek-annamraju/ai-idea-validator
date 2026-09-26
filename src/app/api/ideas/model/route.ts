import { NextRequest, NextResponse } from "next/server";
import { completeJSON, claudeAvailable } from "@/lib/ai/claude";
import { mapRefs, ModelOutputSchema, type ModelInput } from "@/lib/ideaModel";
import { sanitizeForExternal } from "@/lib/pii";
import { withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The Structured tab's model of the idea: everything known so far, turned into
 * short, labelled, cited statements. Offline (or if the call fails) the client
 * keeps the model it derives itself, so this only ever improves on it.
 */
const SYSTEM = `You maintain the current model of a startup idea: the single source of truth someone can understand in 30 seconds. You get everything discovered so far (the idea, numbered evidence e1…eN, assumptions, open questions, research, customer and business-case notes).

Write INFORMATION, not an essay:
- Short statements, 3–14 words. Fragments are fine. No "Based on research…", no hedging prose, no emojis, no markdown.
- Good: "Bedtime takes 60–90 min most nights". Bad: "Users appear to experience significant challenges with…".
- Say each thing once; never repeat the same point in two sections.
- Never invent numbers, names, competitors or facts. If it isn't in the input, it's unknown: leave the field "" or the list empty.

Label every claim with how we know it (kind) and cite evidence (refs, e.g. ["e3","e7"]):
- fact: directly supported by a cited source (needs refs).
- observation: a pattern across what people said (needs refs).
- hypothesis: a proposed interpretation (the solution is always a hypothesis unless evidence shows it working).
- assumption: believed, not validated.
- unknown: no reliable information.
A claim with no refs can only be hypothesis, assumption or unknown.

Sections:
- glance: idea (one sentence), forWhom (the primary user/customer), problem (one sentence), solution (one sentence).
- problem: core claim; who (short segment names); pains (≤4); frequency and severity only if the evidence says so, else "unknown"; consequences and rootCauses (≤3 each).
- people: up to 4 distinct people/segments actually discussed (customers, segments). need, pain, behavior (what they do today), jtbd ("When …, I want to …, so I can …"); more.* only where known.
- needs: top needs with strength; jobs (functional / emotional / social); unmet = needs current alternatives don't address.
- alternatives: what people do today instead (competitors, software, manual workarounds, spreadsheets, outsourcing, doing nothing): who uses it, why, what's missing.
- solution: proposed (hypothesis), capabilities (2–4 word chips), mapping of each core problem to the capability that addresses it, value (1–2).
- gaps: contradictions (different people said different things; sides = the two positions), assumptions (untested beliefs), unknowns (where there's no evidence at all), questions (open questions).
- next: the 3–5 highest-value unanswered questions, each with why it matters (one line) and who should take it: buddies (gut check, everyday reality), mentor (reframing, hidden assumptions), researcher (evidence, market, competitors), domain_expert (industry workflows, safety, regulation), end_user (would customers use/switch/buy), investors (business model, pricing, market), cofounder (MVP, build, team, operations).`;

async function handle(req: NextRequest) {
  let body: { input?: ModelInput };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const input = body.input;
  if (!input?.brief || !Array.isArray(input.evidenceIds)) return NextResponse.json({ error: "Nothing to model yet" }, { status: 400 });
  if (!claudeAvailable()) return NextResponse.json({ live: false });

  const { safe } = sanitizeForExternal(JSON.stringify(input.brief));
  try {
    const raw = await completeJSON({
      system: SYSTEM,
      messages: [{ role: "user", content: `Everything known so far (JSON):\n${safe.slice(0, 60_000)}` }],
      schema: ModelOutputSchema,
      maxTokens: 6000,
      effort: "low",
    });
    if (!raw) return NextResponse.json({ live: false });
    return NextResponse.json({ live: true, model: mapRefs(raw, input.evidenceIds) });
  } catch {
    return NextResponse.json({ live: false });
  }
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "idea-model", () => handle(req));
}
