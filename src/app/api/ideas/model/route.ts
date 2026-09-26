import { NextRequest, NextResponse } from "next/server";
import { completeJSON, claudeAvailable } from "@/lib/ai/claude";
import { mapRefs, PART_NAMES, PART_SCHEMAS, type ModelInput, type Part } from "@/lib/ideaModel";
import { sanitizeForExternal } from "@/lib/pii";
import { withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * "Everything in 5 mins": one small agent per part of the page (the client
 * calls all four at once), each writing a few short, cited statements. Short
 * calls, small outputs; offline or on failure the client keeps the model it
 * derives from what's recorded.
 */
const RULES = `You are one of four analysts building the current model of a startup idea (its "Idea DNA"), from everything investigated so far: the idea, numbered evidence e1…eN, assumptions, open questions, research synthesis, customer and business-case notes, and digests of documents the founder shared (their claims are the founder's material, not independent evidence; only e1…eN can be cited as refs).

SYNTHESISE, DON'T SUMMARISE: turn many findings into patterns and conclusions. Never restate findings one by one, never paste quotes.
PRIORITISE: only what a founder actually needs to know. Respect the item limits; fewer is better.
SHORT: every string 3–16 words. Fragments fine. No prose, hedging, emojis or markdown.
NEVER INVENT: no numbers, names, prices, market sizes, competitors or segments that aren't in the input. If the investigation doesn't establish something, use "" (or an empty list); the page then says "Not established yet". No generic startup advice.
LABEL (kind) and CITE (refs like ["e3","e7"]):
- fact: directly supported by a cited source (needs refs)
- observation: a pattern across what people said (needs refs)
- hypothesis: a proposed interpretation (a solution or value is a hypothesis unless evidence shows it)
- assumption: believed, not validated
- unknown: no reliable information
A claim with no refs can only be hypothesis, assumption or unknown.
NO OVERLAP: other analysts write the other parts (listed below); don't repeat their content.`;

const TASKS: Record<Part, string> = {
  core: `YOUR PART: the idea at a glance.
- idea: line (one sentence: what it is), does (what the product/service does), forWhom (who it's broadly for).
- customer: primary (the primary customer, as a claim), user (who uses it), buyer (who decides/pays), bestFit (best-fit segment), segments (the 2–3 most important only).
- problem: core (the clearest possible statement of the actual problem, as the evidence shows it: it may differ from the founder's framing), severity and frequency ("unknown" unless evidenced), who (≤3).
- solution: hypothesis (current solution hypothesis), capabilities (3–5 short chips; refs only where evidence backs that capability), mapping (≤4: problem → capability).
- value: primary (the main outcome, only if the investigation supports it; else text ""), outcomes (≤3 chips, e.g. "Saves time", "Reduces risk").
Others cover: current reality, unmet need, competition, market, business model, adoption barriers, what we've learned, assumptions, gaps, next question.`,
  landscape: `YOUR PART: how things are today.
- reality: today (one line: what happens today if this product doesn't exist), patterns (3–5 most relevant: existing products, competitors, manual workflows, spreadsheets, workarounds, outsourcing, doing nothing), each with a short note.
- unmet: main (the single most important unmet need across personas and research), supporting (2–4 needs).
- competition: items (≤5 most relevant: direct / indirect / substitute; for each: who they serve → what they solve → what appears missing), fit (one line: where this idea might fit).
Others cover: idea, customer, problem, solution, value, market, business model, barriers, learnings, assumptions, gaps, next question.`,
  market: `YOUR PART: opportunity and money.
- market: context (market context, only as evidenced), signals (≤3 demand signals / trends), segments (≤3 attractive segments), size ("" unless a size is actually established in the evidence; never estimate TAM/SAM/SOM).
- business: whoPays (as a claim), payFor, model (potential monetisation), dynamics (purchasing dynamics). Hypotheses unless evidenced; never invent pricing.
- barriers: the 3–5 biggest things that could prevent adoption (switching costs, trust, integration, compliance, existing workflows, resistance, budget…), each with a one-word tag, from the evidence where possible.
Others cover: idea, customer, problem, solution, value, current reality, unmet need, competition, learnings, assumptions, gaps, next question.`,
  knowledge: `YOUR PART: the knowledge state.
- learned: the 3–5 strongest discoveries from the whole investigation: genuine synthesised insights that changed the thinking (e.g. "The pain is broader than RFX creation"), each with a one-line detail and refs to the evidence behind it.
- assumptions: the ≤5 assumptions that, if false, would most change the customer, problem, solution, business model or adoption; status validated (only with evidence) / partial / unvalidated; area.
- gaps: the 3–5 highest-impact contradictions, unknowns, gaps or risks (ranked by how much learning otherwise would change the idea), with type and impact.
- next: the single most important unanswered question right now, why it matters (one line), and who should take it: buddies (gut check), mentor (reframing, hidden assumptions), researcher (evidence, market, competitors), domain_expert (industry workflows, regulation), end_user (would customers use/switch/buy), investors (business model, pricing), cofounder (MVP, build, integration, team).
Others cover: idea, customer, problem, solution, value, current reality, unmet need, competition, market, business model, barriers.`,
};

async function handle(req: NextRequest) {
  let body: { input?: ModelInput; part?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const input = body.input;
  const part = PART_NAMES.find((p) => p === body.part);
  if (!part || !input?.brief || !Array.isArray(input.evidenceIds)) return NextResponse.json({ error: "Nothing to model yet" }, { status: 400 });
  if (!claudeAvailable()) return NextResponse.json({ live: false });

  const { safe } = sanitizeForExternal(JSON.stringify(input.brief));
  try {
    const raw = await completeJSON({
      system: `${RULES}\n\n${TASKS[part]}`,
      messages: [{ role: "user", content: `Everything investigated so far (JSON):\n${safe.slice(0, 50_000)}` }],
      schema: PART_SCHEMAS[part] as never,
      maxTokens: 1800,
      effort: "low",
      thinking: "off",
    });
    if (!raw) return NextResponse.json({ live: false });
    return NextResponse.json({ live: true, part, model: mapRefs(raw, input.evidenceIds) });
  } catch {
    return NextResponse.json({ live: false });
  }
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "idea-model", () => handle(req));
}
