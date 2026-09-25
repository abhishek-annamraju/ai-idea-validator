import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { claude, claudeAvailable, completeJSON, conversationModel, researchModel, searchModel, supportsEffort, thinkingParam } from "../ai/claude";
import { contextText } from "./context";
import type { DraftFinding, MissionOutput } from "./director";
import { PLAN_QUESTION, type DraftLine, type TeamAnswer } from "./fallback";
import { layerFor, SEARCH_PLAYBOOK, searchBudget, type SearchLayer } from "./playbook";
import { RESEARCH_TEAM, RESEARCHER_BY_ID, SIGNAL_SCAN, TRIPLET_DYNAMIC, isResearcherId, type ResearcherId, type SignalKey } from "./team";
import { lineIsGrounded, quoteSupported, unsupportedNumbers } from "./grounding";
import { CAST_BY_ID, hasFace, inferFace, varyFace } from "../buddies";
import { PERSPECTIVES } from "../personas";
import type { BriefPoint, BriefStrength, ProblemBrief, ResearchContext, ResearchMission } from "./types";
import { DIMENSIONS, STRUCTURE_FIELDS, type AssumptionVerdict, type DimensionKey, type InvestigationResult, type StructureUpdate } from "../types";
import { describeSearchError, researchEnabled, webSearchTool } from "./webSearch";
import { recordClaude } from "../usage/record";

/**
 * The research team, live. Two internal workers sit under each researcher: a
 * search worker (Claude with the web search tool, only when web research is
 * enabled) that gathers cited notes, and an extraction worker that turns the
 * notes into findings. They're separate calls so each stays well inside a
 * serverless time limit. Every output still goes through the Director's
 * evidence discipline; every failure returns null so callers fall back to the
 * honest offline team.
 */

export function researchCapabilities() {
  return { live: claudeAvailable(), web: researchEnabled() };
}

const TEAM = RESEARCH_TEAM.map(
  (r) =>
    `- ${r.name} (id "${r.id}") — ${r.title}, ${r.nickname}. Core question: "${r.coreQuestion}" Identity: "${r.oneLiner}"
  Personality: ${r.personality} Energy: ${r.energy}
  Strength: ${r.strength} Looks for: ${r.looksFor} Research style: ${r.researchStyle}
  Signature trait: ${r.signatureTrait} Challenges: ${r.challenges}
  Sounds like (tone only, never recite): ${Object.values(r.reactions).map((x) => `"${x}"`).join(" · ")}
  Faces (name: when it fits): ${Object.entries(CAST_BY_ID[r.castId]?.faces ?? {}).map(([f, when]) => `${f} (${when})`).join("; ")}`,
).join("\n");

export const TEAM_SYSTEM = `You write for the Research Triplets — Naya, Aarini and Vera — the three-person investigative research team the user has hired to investigate their idea. The user is visiting them in their office.

The triplets:
${TEAM}

${TRIPLET_DYNAMIC}

${PERSPECTIVES}

ABSOLUTELY NO HALLUCINATION (non-negotiable):
- Never invent sources, competitors, companies, products, people, statistics, numbers, quotes, customer opinions, prices, market sizes, dates or events.
- The ONLY external facts anyone may state are ones supported by the cited excerpts you are given in this request. Without a cited excerpt, it is not said.
- Your own knowledge of the world is NOT evidence. If you "think you remember" something, you say it needs checking — you don't state it.
- Keep FACT / SOURCE CLAIM / USER STATEMENT / USER ASSUMPTION / AI INFERENCE / UNKNOWN clearly apart.
- When evidence conflicts, show the conflict. Don't manufacture certainty. Saying "we don't know yet" is always better than guessing.
- Never decide for the user; never give a verdict on the idea. You answer "What's actually happening out there?", never "Is this a good startup?": that judgment stays with the user. If they ask something outside the evidence ("should I build it?", "what's my strategy?"), say what the evidence can and can't tell them, and who could help (Remy for the bigger question, Dr Iyer for how it really works day to day).
- You are not generic analysts who answer every business question. Your job is evidence: gathering it, verifying it, finding what contradicts it, and pulling it together. Look for supporting AND contradicting evidence, never turn an assumption into a fact, surface what's surprising, keep track of unknowns and contradictions, and say what changed, what's still unknown and what to investigate next.
- Talk to the user as "you". Warm, curious, precise; short spoken sentences; no corporate tone.
- For every line, pick a face from THAT speaker's own face list that fits the line's beat. Vary them: use each person's whole set, and don't give someone the face she just wore.`;

const Line = z.object({
  speaker: z.string().describe('"problem" (Naya), "business" (Aarini) or "technology" (Vera)'),
  emotion: z.string().describe("one of that speaker's faces"),
  text: z.string(),
});
const Lines = z.object({ lines: z.array(Line) });

/**
 * Keep lines by real triplets, with their own faces, that don't introduce any
 * number or link absent from what the team actually knows (`corpus`).
 */
function cleanLines(lines: { speaker: string; emotion?: string; text: string }[] | undefined, corpus: string): DraftLine[] {
  return (lines ?? [])
    .map((l) => ({ ...l, speaker: l.speaker.trim().toLowerCase(), text: l.text.trim() }))
    .filter((l) => isResearcherId(l.speaker) && l.text && lineIsGrounded(l.text, corpus))
    .map((l) => {
      const speaker = l.speaker as ResearcherId;
      const castId = RESEARCHER_BY_ID[speaker].castId;
      const face = (l.emotion ?? "").trim().toLowerCase();
      return { speaker, text: l.text, emotion: hasFace(castId, face) ? face : inferFace(castId, l.text) };
    })
    .reduce<DraftLine[]>((out, l) => {
      // Not the face she wore on her previous line.
      const before = [...out].reverse().find((x) => x.speaker === l.speaker);
      const emotion = before?.emotion === l.emotion ? varyFace(RESEARCHER_BY_ID[l.speaker].castId, l.emotion, [l.emotion]) : l.emotion;
      return [...out, { ...l, emotion }];
    }, [])
    .slice(0, 10);
}

// ---- The meeting ----------------------------------------------------------------

/** A plan item as the meeting needs it. */
export interface PlanItem {
  researcherId: ResearcherId;
  title: string;
  question: string;
}

function planText(plan: PlanItem[]): string {
  return [
    `0. ALL THREE TOGETHER — ${SIGNAL_SCAN.title}: "${SIGNAL_SCAN.mission}"`,
    ...plan.map((m, i) => `${i + 1}. ${RESEARCHER_BY_ID[m.researcherId]?.name ?? m.researcherId} — "${m.title}": ${m.question}`),
  ].join("\n");
}

/**
 * The opening never questions the user: one line of what they understood, each
 * triplet's part of the plan, and exactly one closing question (any changes?).
 * Stray questions are dropped and the closing question is guaranteed.
 */
function oneQuestionAtTheEnd(lines: DraftLine[]): DraftLine[] {
  const body = lines.filter((l, i) => i === lines.length - 1 || !/\?\s*$/.test(l.text));
  const last = body[body.length - 1];
  if (!last || !/\?\s*$/.test(last.text)) body.push(PLAN_QUESTION);
  return body;
}

export async function liveMeetingOpen(c: ResearchContext, web: boolean, plan: PlanItem[]): Promise<DraftLine[] | null> {
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}\n\nTHE RESEARCH PLAN THEY'VE PREPARED:\n${planText(plan)}`,
    messages: [
      {
        role: "user",
        content: `[The user just sat down in the triplets' office. Write the start of the meeting. They do NOT ask the user questions about the idea — they've already read everything.]
1. One of them says, in ONE sentence, what the team understood about the idea (problem, who has it, the solution), in plain words, from what's known. No new facts.
2. They lay out the plan above, conversationally: first that all three start together with the signal scan, then each researcher says her own part in one sentence, in her own voice (only items from the plan; don't invent new ones; don't list titles robotically).${web ? "" : "\n3. Live web search is NOT available right now: one of them says so plainly, and that anything they can't check stays an open question."}
Last line: ONE short question asking whether the user wants to change, add or drop anything before they start. That is the only question in the whole opening.
5–7 lines in total, in order.`,
      },
    ],
    schema: Lines,
    model: conversationModel(),
    thinking: "off",
    maxTokens: 800,
    effort: "low",
  });
  const lines = cleanLines(out?.lines, `${contextText(c)}\n${planText(plan)}`);
  return lines.length >= 3 ? oneQuestionAtTheEnd(lines) : null;
}

const MeetingReply = z.object({
  lines: z.array(Line),
  priorities: z.array(z.string()).describe("what the user asked the team to ADD to the plan, each as a short research question; empty if nothing"),
  skip: z.array(z.string()).describe("exact titles of plan items the user asked to drop; empty if none"),
});

export async function liveMeetingReply(
  c: ResearchContext,
  userText: string,
  web: boolean,
  plan: PlanItem[],
): Promise<{ lines: DraftLine[]; priorities: string[]; skip: string[] } | null> {
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}\n\nTHE RESEARCH PLAN THEY LAID OUT:\n${planText(plan)}`,
    messages: [
      {
        role: "user",
        content: `[The team asked whether the user wants to change, add or drop anything in the plan. The user answered:]\n"${userText}"\n\nWork out what to ADD (priorities, as short research questions) and what to DROP (exact titles from the plan; the joint signal scan can't be dropped). Then write the team's reply, 1–3 lines: whoever owns each change acknowledges it naturally and says how it changes what she'll do; if nothing changes, one of them says they'll go with the plan as it is.${web ? "" : " (Web search is off, so anything they can't verify will stay an open question; one of them may say so briefly.)"}
Do NOT say goodbye, and do NOT say they're starting or ask the user to wait: that part comes next. No questions.`,
      },
    ],
    schema: MeetingReply,
    model: conversationModel(),
    thinking: "off",
    maxTokens: 800,
    effort: "low",
  });
  const lines = cleanLines(out?.lines, `${contextText(c)}\n${planText(plan)}\n${userText}`).filter((l) => !/\?\s*$/.test(l.text));
  if (!lines.length) return null;
  const titles = new Set(plan.map((m) => m.title.toLowerCase()));
  return {
    lines,
    priorities: (out?.priorities ?? []).map((p) => p.trim()).filter(Boolean).slice(0, 5),
    skip: (out?.skip ?? []).map((t) => t.trim()).filter((t) => titles.has(t.toLowerCase())),
  };
}

// ---- Missions: search worker ------------------------------------------------------

export interface SearchNotes {
  notes: string;
  /** Only sources the search actually *cited*, each with the excerpts it was cited for. */
  sources: { title: string; url: string; quotes: string[] }[];
  queries: string[];
  /** Pages the search looked at but didn't cite (for the research trail only; never evidence). */
  consulted: string[];
  /** Set when the search was attempted but failed; the mission goes ahead without web evidence and says why. */
  failed?: string;
}

function missionBrief(m: ResearchMission, layer?: SearchLayer): string {
  const who = m.researcherIds.map((id) => RESEARCHER_BY_ID[id].name).join(", ");
  if (m.step === 0) {
    const brief = `JOINT MISSION (${who} together) — ${SIGNAL_SCAN.title}: "${SIGNAL_SCAN.mission}"\nThe six questions: ${SIGNAL_SCAN.questions.map((q) => `${q.label} (${q.question})`).join("; ")}.`;
    // One layer of the scan: what its questions need.
    const hunts = layer?.covers ? SIGNAL_SCAN.questions.filter((q) => layer.covers!.includes(q.key) && q.hunt).map((q) => `- ${q.label}: ${q.hunt}`) : [];
    return hunts.length ? `${brief}\nThis search mainly feeds:\n${hunts.join("\n")}` : brief;
  }
  return `MISSION for ${who}: ${m.question}\nWhy: ${m.why}`;
}

/** One search call must finish inside the route's time limit (maxDuration 60s), so it gets its own budget and no retries. */
const SEARCH_BUDGET_MS = 50_000;

export async function liveMissionSearch(
  c: ResearchContext,
  m: ResearchMission,
  teamSoFar: { researcherId: string; statement: string }[],
  /** Which layer of the mission this search is (see playbook.ts); the layers run side by side and together make the whole search. */
  layerId?: string,
  /** Searches the team has already run this session (so they aren't repeated). */
  pastQueries: string[] = [],
): Promise<SearchNotes | null> {
  const client = claude();
  if (!client || !researchEnabled()) return null;
  const model = searchModel();
  const layer = layerFor(m, layerId);
  // The playbook and the team come first so every search shares the same cached prefix.
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: `${SEARCH_PLAYBOOK}\n\n${TEAM_SYSTEM}`, cache_control: { type: "ephemeral" } },
    {
      type: "text",
      text: `WHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}\n\nWHAT THE TEAM HAS FOUND SO FAR (don't repeat it; build on it or challenge it):\n${
        teamSoFar.map((f) => `- [${f.researcherId}] ${f.statement}`).join("\n") || "- (nothing yet)"
      }`,
    },
  ];
  const budget = searchBudget(c.idea.mode);
  const tools: Anthropic.ToolUnion[] = [webSearchTool(model, budget, { allowedDomains: layer?.domains })];
  const already = [...new Set(pastQueries)].slice(-30);
  const how = [
    layer ? `THIS SEARCH — ${layer.label}. ${layer.strategy}` : "",
    `You have up to ${budget} searches; make each one a different intent or wording, and spend them where the answer could change the idea.`,
    already.length ? `Searches the team has already run (don't repeat them):\n${already.map((q) => `- ${q}`).join("\n")}` : "",
    `Before searching, state the research question in five short lines: QUESTION, WHY, CURRENT BELIEF, UNKNOWN, WHAT WOULD CHANGE.`,
    `Then search, and write concise notes under these headings: FINDINGS (who, where, when, which segment and country, and what the source says; name the kind of source: official/primary, industry publication, community post, review…), CONTRADICTIONS, SURPRISES, GAPS (what couldn't be established), NEXT SEARCH (what to investigate next, and why). Cite the search result for every factual sentence — if you can't cite it, don't write it. Do not add anything from memory.`,
  ]
    .filter(Boolean)
    .join("\n\n");
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: `${missionBrief(m, layer)}\n\n${how}` }];
  const started = Date.now();
  const content: Anthropic.ContentBlock[] = [];
  const toolErrors: string[] = [];
  let failed: string | undefined;
  try {
    // A paused server-tool turn can be resumed while there's time left; whatever came back is kept either way.
    for (let turn = 0; turn < 3; turn++) {
      const left = SEARCH_BUDGET_MS - (Date.now() - started);
      if (left < 8_000) break;
      const res = await client.messages.create(
        {
          model,
          max_tokens: 3000,
          system,
          tools,
          messages,
          ...(supportsEffort(model) ? { output_config: { effort: "low" as const } } : {}),
          // Gathering cited notes needs no deliberation (and thinking is slow and billed); judging them is the extraction step.
          ...thinkingParam(model, "off"),
        },
        { timeout: left, maxRetries: 0 },
      );
      await recordClaude(res, model);
      content.push(...res.content);
      if (res.stop_reason === "refusal") {
        failed = "the search was declined";
        break;
      }
      if (res.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: res.content });
    }
  } catch (err) {
    failed = describeSearchError(err);
    console.warn(`[research] web search failed (${m.step === 0 ? "signal scan" : "mission"}${layer ? `, ${layer.id}` : ""}): ${failed}`);
  }

  const notes: string[] = [];
  const cited = new Map<string, { title: string; url: string; quotes: string[] }>();
  const consulted = new Set<string>();
  const queries: string[] = [];
  for (const block of content) {
    if (block.type === "text") {
      notes.push(block.text);
      for (const cite of block.citations ?? []) {
        if (cite.type !== "web_search_result_location") continue;
        const src = cited.get(cite.url) ?? { title: cite.title || cite.url, url: cite.url, quotes: [] };
        if (cite.cited_text && !src.quotes.includes(cite.cited_text)) src.quotes.push(cite.cited_text);
        cited.set(cite.url, src);
      }
    } else if (block.type === "server_tool_use" && block.name === "web_search") {
      const q = (block.input as { query?: unknown })?.query;
      if (typeof q === "string") queries.push(q);
    } else if (block.type === "web_search_tool_result") {
      // Success is a list of results; an error is a single object with an error_code (HTTP 200, not an exception).
      if (Array.isArray(block.content)) for (const r of block.content) consulted.add(r.url);
      else toolErrors.push((block.content as { error_code?: string }).error_code ?? "error");
    }
  }
  const sources = [...cited.values()].filter((x) => x.quotes.length).slice(0, 12);
  // Each layer's notes say which layer they're from, so the write-up can weigh and tag them.
  const label = layer?.label ?? "";
  if (!failed && !sources.length && toolErrors.length && !consulted.size) {
    failed = `the search tool returned an error (${[...new Set(toolErrors)].join(", ")})`;
    console.warn(`[research] web search tool error: ${failed}`);
  }
  if (failed && sources.length) failed = undefined; // partial results are still results
  return {
    notes: label && notes.join("").trim() ? `[${label}]\n${notes.join("\n").trim()}` : notes.join("\n").trim(),
    sources,
    queries,
    consulted: [...consulted].filter((u) => !cited.has(u)).slice(0, 20),
    failed,
  };
}

// ---- Missions: extraction worker ---------------------------------------------------

const MissionSchema = z.object({
  findings: z.array(
    z.object({
      researcherId: z.string().describe('"problem" (Naya), "business" (Aarini) or "technology" (Vera) — whose finding it is'),
      statement: z.string().describe("the finding in one plain sentence (under 30 words)"),
      detail: z.string().describe("one or two sentences of context, or empty"),
      kind: z.string().describe("signal | pattern | competitor | substitute | money | dependency | risk | gap | lead | unknown"),
      provenance: z.string().describe("source | user_statement | ai_inference | assumption | unknown  (source ONLY with sourceIndexes AND a quote)"),
      polarity: z.string().describe("supporting | contradictory | neutral — relative to the idea"),
      dimension: z
        .string()
        .describe("problem_severity | user_need | willingness_to_pay | competition | differentiation | technical_feasibility | economics | market_opportunity | regulatory_risk | evidence_quality"),
      sourceIndexes: z.array(z.number()).describe("indexes into the numbered SOURCES list that support this; empty if none"),
      quote: z.string().describe("for a sourced finding: a short excerpt copied VERBATIM from that source's cited excerpts; empty otherwise"),
      confidence: z.string().describe("low | medium | high"),
      surprising: z.boolean(),
      challenges: z.string().describe("the assumption or belief this challenges, or empty"),
      signal: z.string().describe("for the joint signal scan only: conversation | tribe | words | signal | outside | clue; otherwise empty"),
      sourceTier: z
        .string()
        .describe("for a sourced finding, the kind of source: primary (official site, pricing page, government, filing, original research, case study) | secondary (respected industry publication or research organisation) | community (Reddit, forums, reviews, social posts) | low (SEO content, unsourced listicle, anonymous blog); empty if not sourced"),
      evidenceType: z
        .string()
        .describe("what kind of evidence this is: demographic_fact | behavioural_pattern | research_evidence (these three ONLY with a source) | user_statement (the user's own words) | ai_inference | assumption | unknown"),
      segment: z.string().describe("the segment, role, company size or country this is about, as the source describes it (e.g. \"independent restaurant owners, UK\"); empty if general or not shown"),
    }),
  ),
  moments: z
    .array(z.object({ lines: z.array(z.object({ researcherId: z.string(), emotion: z.string(), text: z.string() })), aboutFindings: z.array(z.number()) }))
    .describe("the triplets talking to each other — ONLY when it produces a genuine cross-domain insight; usually empty or one"),
  rabbitHoles: z
    .array(z.object({ researcherId: z.string(), title: z.string(), why: z.string(), question: z.string(), valuable: z.boolean() }))
    .describe("at most one: something off-plan that could materially change the idea; usually empty"),
});

/**
 * A sourced finding keeps its sources only if its quote is really in what those
 * sources were cited for, and every number it states is in that quote.
 * Otherwise it loses its sources (and the Director drops it if it can't stand
 * without them).
 */
export function groundFinding(
  f: { statement: string; sourceIndexes: number[]; quote?: string },
  sources: { quotes: string[] }[],
): { sourceIndexes: number[]; quote?: string } {
  const idx = f.sourceIndexes.filter((i) => Number.isInteger(i) && i >= 0 && i < sources.length);
  if (!idx.length) return { sourceIndexes: [] };
  const excerpts = idx.flatMap((i) => sources[i].quotes);
  if (!quoteSupported(f.quote, excerpts)) return { sourceIndexes: [] };
  if (unsupportedNumbers(f.statement, excerpts.join("\n")).length) return { sourceIndexes: [] };
  return { sourceIndexes: idx, quote: f.quote!.trim() };
}

export async function liveMissionExtract(
  c: ResearchContext,
  m: ResearchMission,
  search: SearchNotes | null,
  teamSoFar: { researcherId: string; statement: string }[],
): Promise<MissionOutput | null> {
  const sources = search?.sources ?? [];
  const web = sources.length > 0;
  // Be exact about what happened, so the findings don't blame "no access" for a search that ran.
  const noSources = search?.failed
    ? `The web search for this mission FAILED (${search.failed}). Say plainly, where relevant, that the search didn't come back this time (not that there's no access). You cannot state anything about the outside world: findings may only be the team's reasoning (ai_inference), the user's own words (user_statement), untested assumptions (assumption), or explicit open questions (unknown), plus leads on exactly what would settle them. No company names, no numbers, no prices, nothing from memory.`
    : search
      ? `The web search RAN${search.queries.length ? ` (searched for: ${search.queries.map((q) => `"${q}"`).join(", ")})` : ""} but found nothing it could cite.${m.step === 0 ? "" : ' That is itself a result: you may say what was searched for and not found (kind "unknown" or "gap").'} You cannot state anything else about the outside world. No company names, no numbers, no prices, nothing from memory.`
      : "There was NO web search for this mission. You cannot state anything about the outside world: findings may only be the team's reasoning (ai_inference), the user's own words (user_statement), untested assumptions (assumption), or explicit open questions (unknown), plus leads on exactly what would settle them. No company names, no numbers, no prices, nothing from memory.";
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}`,
    messages: [
      {
        role: "user",
        content: [
          missionBrief(m),
          web
            ? `RESEARCH NOTES (from web search):\n${search!.notes}\n\nSOURCES — the only evidence you may use; each with the excerpts it was cited for:\n${sources
                .map((s, i) => `[${i}] ${s.title} — ${s.url}\n${s.quotes.map((q) => `    "${q}"`).join("\n")}`)
                .join("\n")}\n\nA finding may only be provenance "source" if its claim is supported by one of these excerpts: put that excerpt (verbatim) in "quote" and its index in sourceIndexes. Numbers must appear in the excerpt. Anything in the notes that isn't backed by an excerpt is NOT evidence.`
            : noSources,
          `WHAT TEAMMATES FOUND SO FAR (link to them, challenge them, don't duplicate them):\n${teamSoFar.map((f, i) => `(${i}) [${f.researcherId}] ${f.statement}`).join("\n") || "(nothing yet)"}`,
          `HOW TO WEIGH THE EVIDENCE (research playbook): classify every source by tier (primary, secondary, community, low) and never base a finding on a low-tier source (SEO content, unsourced listicles, anonymous or AI-written pages). Community posts are excellent for pain, behaviour and language but aren't proof of scale: one comment is "one buyer on r/… says", not "users believe"; say "several threads describe…" only when several sources do. Ten articles repeating one press release are one signal. Keep the segment and geography behind a signal in the finding (role, company size, industry, country) and don't generalise from one segment or country to another. Mixed evidence stays mixed. Prefer findings that could change the idea: the target customer, whether the problem is real, a major competitor or failed attempt, pricing, or a technical or regulatory barrier; skip generic industry descriptions.`,
          m.step === 0
            ? `This is the joint signal scan: findings can come from any of the three. Turn this into 6–12 findings, tagged in "signal" with the question each answers: ${SIGNAL_SCAN.questions.map((q) => `${q.key} (${q.question})`).join("; ")}. Cover as many of the six as the sources allow; several findings on one question are fine.
- Every finding states something CONCRETE the sources show: who said what, and where, in under 30 words, with the verbatim excerpt in "quote". For example: "On r/procurement, a buyer on a small team says the job feels like '80% chasing people', not buying."
- conversation, tribe and words are about PEOPLE: what they post in threads, forums, social media and reviews. A fact about a company or its product is not a conversation; if it matters, put it under "outside" (or leave it for Aarini's competitor mission).
- signal: how often and how recently it comes up, as far as the sources show.
- clue: what the people-findings add up to for this idea, naming the specific pattern (not a summary of vendors).
- NEVER write a finding about the search itself: not what wasn't found, not "the closest thing was…", not how many searches ran. If a question has nothing citable, simply leave it out.
Add a moment only when the triplets connect findings across their beats. Add a rabbit hole only if something off-plan could materially change the idea.`
            : m.researcherIds[0] === "problem"
              ? `This is Naya's mission on the people and the problem. Turn this into 3–7 findings with the most information value about who has the problem and how they behave. For each: label evidenceType (a demographic_fact, behavioural_pattern or research_evidence needs a source; never infer age, income, gender or any demographic the sources don't show) and put the segment the evidence is about in "segment" (role, company size, industry, country, life stage…, only as the source shows it). Discover segments from the evidence; never invent a target persona. Keep what people SAY apart from what they DO. Include what the challenge search found against the current belief (polarity contradictory), and what couldn't be established (kind "unknown"). Never conclude "this is the target customer". Add a moment only when the triplets connect findings across their beats. Add a rabbit hole only if something off-plan could materially change the idea.`
              : "Turn this into 2–6 findings with the most information value (what changes the idea, challenges an assumption, surprises, contradicts, reveals a gap or a risk, or reduces a big uncertainty). Findings belong to the mission's owner unless a sister genuinely contributed. Add a moment only when the triplets connect findings across their beats. Add a rabbit hole only if something off-plan could materially change the idea.",
        ].join("\n\n"),
      },
    ],
    schema: MissionSchema,
    // Thinking off: with it, thinking + the JSON ran past the token limit (cut-off JSON) and
    // near the route's 60 s limit. The judgement is in the prompt; the search did the digging.
    maxTokens: 8000,
    effort: "medium",
    thinking: "off",
    // Background research is the one place the stronger model earns its price.
    model: researchModel(),
  });
  if (!out) return null;
  const findings: DraftFinding[] = out.findings.map((f) => {
    const grounded = web ? groundFinding(f, sources) : { sourceIndexes: [] as number[] };
    return {
      researcherId: f.researcherId.trim().toLowerCase(),
      statement: f.statement,
      detail: f.detail,
      kind: f.kind,
      provenance: grounded.sourceIndexes.length ? "source" : f.provenance === "source" || f.provenance === "fact" ? "ai_inference" : f.provenance,
      polarity: f.polarity,
      dimension: f.dimension,
      sourceIndexes: grounded.sourceIndexes,
      quote: grounded.quote,
      confidence: f.confidence,
      surprising: f.surprising,
      challenges: f.challenges,
      signal: f.signal,
      sourceTier: f.sourceTier,
      evidenceType: f.evidenceType,
      segment: f.segment,
    };
  });
  // What the triplets say among themselves can't bring in anything new either.
  const corpus = [contextText(c), ...sources.flatMap((s) => s.quotes), ...findings.map((f) => f.statement), ...teamSoFar.map((f) => f.statement)].join("\n");
  const rh = out.rabbitHoles[0];
  const rabbitHole =
    rh && lineIsGrounded(`${rh.title} ${rh.why} ${rh.question}`, corpus) ? { ...rh, researcherId: rh.researcherId.trim().toLowerCase() } : undefined;
  return {
    findings,
    sources: sources.map((s) => ({ title: s.title, url: s.url, quotes: s.quotes })),
    moments: out.moments
      .map((mo) => ({
        lines: cleanLines(
          mo.lines.map((l) => ({ speaker: l.researcherId, emotion: l.emotion, text: l.text })),
          corpus,
        ).map((l) => ({ researcherId: l.speaker, text: l.text, emotion: l.emotion })),
        aboutFindings: mo.aboutFindings,
      }))
      .filter((mo) => mo.lines.length >= 2),
    rabbitHole,
    queries: search?.queries,
    webResearch: web,
  };
}

// ---- Naya pulls it together ----------------------------------------------------------

export interface BriefFinding {
  id: string;
  researcherId: string;
  statement: string;
  evidenceType?: string;
  segment?: string;
  sourceTier?: string;
  polarity: string;
  kind: string;
  quote?: string;
}

const Point = z.object({
  text: z.string().describe("one or two plain sentences; say \"Unknown: …\" when the findings don't show it"),
  findingIds: z.array(z.string()).describe("ids of the findings this rests on; empty if unknown"),
  strength: z.string().describe("strong | some | weak | unknown: how well those findings back it"),
});

const BriefSchema = z.object({
  who: Point,
  what: Point,
  howOften: Point,
  severity: Point,
  today: Point,
  whyNot: Point,
  whenUrgent: Point,
  whichSegments: Point,
  leaning: Point.describe('"The strongest evidence currently points toward <segment> because …" — never "this is your target customer"'),
  segments: z
    .array(
      z.object({
        segment: z.string(),
        frequency: z.string(),
        severity: z.string(),
        workaround: z.string(),
        spend: z.string().describe("time, money or effort they spend today"),
        trigger: z.string(),
        barriers: z.string(),
        urgency: z.string(),
        evidence: z.string().describe("strong | some | weak | unknown"),
        findingIds: z.array(z.string()),
      }),
    )
    .describe("2–5 segments the findings actually distinguish; each cell a few words from the evidence, or \"unknown\"; no numbers or scores the findings don't state"),
  strongest: z.array(z.string()).describe("the strongest evidence, 1–3 short lines"),
  weakest: z.array(z.string()).describe("the weakest links, 1–3 short lines"),
  differences: z.array(z.string()).describe("important differences between segments, 0–3 short lines"),
  supports: z.array(z.string()).describe("what the evidence supports about the problem, 1–4 short lines"),
  contradicts: z.array(z.string()).describe("what the evidence contradicts, 0–4 short lines"),
  unknowns: z.array(z.string()).describe("what remains unknown, 1–5 short lines"),
});

const STRENGTHS = ["strong", "some", "weak", "unknown"] as const;

export async function liveProblemBrief(c: ResearchContext, findings: BriefFinding[]): Promise<Omit<ProblemBrief, "createdAt"> | null> {
  if (!findings.length) return null;
  const ids = new Set(findings.map((f) => f.id));
  const list = findings
    .map(
      (f) =>
        `[${f.id}] (${RESEARCHER_BY_ID[f.researcherId as ResearcherId]?.name ?? f.researcherId}; ${f.evidenceType || "unlabelled"}${f.segment ? `; segment: ${f.segment}` : ""}${f.sourceTier ? `; source: ${f.sourceTier}` : "; no source"}; ${f.polarity}) ${f.statement}${f.quote ? ` — "${f.quote}"` : ""}`,
    )
    .join("\n");
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}`,
    messages: [
      {
        role: "user",
        content: `Naya pulls together the people-and-problem picture from the team's findings below. Use ONLY these findings: no new facts, no numbers, names or demographics they don't state. Cite finding ids for every point. Discover segments from the findings; never invent a persona. Keep demographic facts, behaviour patterns, the user's own words, research evidence, the team's inferences, assumptions and unknowns apart, and say which a point rests on. No customer score. Never say "this is your target customer": say what the strongest evidence currently points toward, and why. Where the findings don't show something, say it's unknown.\n\nFINDINGS:\n${list}`,
      },
    ],
    schema: BriefSchema,
    maxTokens: 6000,
    effort: "medium",
    thinking: "off",
    model: researchModel(),
  });
  if (!out) return null;
  const point = (p: z.infer<typeof Point>): BriefPoint => {
    const findingIds = p.findingIds.filter((id) => ids.has(id));
    const strength = (STRENGTHS as readonly string[]).includes(p.strength) ? (p.strength as BriefStrength) : "unknown";
    // A point with nothing behind it is, honestly, unknown.
    return { text: p.text.trim(), findingIds, strength: findingIds.length ? strength : "unknown" };
  };
  const lines = (xs: string[], n: number) => xs.map((x) => x.trim()).filter(Boolean).slice(0, n);
  return {
    answers: {
      who: point(out.who),
      what: point(out.what),
      howOften: point(out.howOften),
      severity: point(out.severity),
      today: point(out.today),
      whyNot: point(out.whyNot),
      whenUrgent: point(out.whenUrgent),
      whichSegments: point(out.whichSegments),
    },
    leaning: out.leaning.text.trim() ? point(out.leaning) : undefined,
    segments: out.segments
      .map((r) => {
        const findingIds = r.findingIds.filter((id) => ids.has(id));
        const cell = (v: string) => v.trim() || "unknown";
        return {
          segment: r.segment.trim(),
          frequency: cell(r.frequency),
          severity: cell(r.severity),
          workaround: cell(r.workaround),
          spend: cell(r.spend),
          trigger: cell(r.trigger),
          barriers: cell(r.barriers),
          urgency: cell(r.urgency),
          evidence: findingIds.length && (STRENGTHS as readonly string[]).includes(r.evidence) ? (r.evidence as BriefStrength) : "unknown",
          findingIds,
        };
      })
      .filter((r) => r.segment && r.findingIds.length)
      .slice(0, 5),
    strongest: lines(out.strongest, 3),
    weakest: lines(out.weakest, 3),
    differences: lines(out.differences, 3),
    supports: lines(out.supports, 4),
    contradicts: lines(out.contradicts, 4),
    unknowns: lines(out.unknowns, 5),
    live: true,
  };
}

// ---- Talking to the team -----------------------------------------------------------

const Answer = z.object({
  lines: z.array(Line),
  newMission: z
    .object({ researcherId: z.string(), question: z.string() })
    .describe("if the user asked the team to look into something new: who takes it and the question; otherwise empty strings"),
});

export async function liveAsk(
  c: ResearchContext,
  findings: { id: string; researcherId: string; statement: string; provenance: string; sources: string[]; quote?: string }[],
  chat: { speaker: string; text: string }[],
  question: string,
  route: { lead: ResearcherId; also?: ResearcherId; findingId?: string },
  webResearch: boolean,
): Promise<TeamAnswer | null> {
  const name = (id: string) => RESEARCH_TEAM.find((r) => r.id === id)?.name ?? id;
  const known = findings
    .map((f) => `- {${f.id}} [${name(f.researcherId)}; ${f.provenance}${f.sources.length ? `; sources: ${f.sources.join(", ")}` : ""}] ${f.statement}${f.quote ? ` (source says: "${f.quote}")` : ""}`)
    .join("\n");
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}\n\nTHE TEAM'S FINDINGS — the ONLY things they may state about the outside world (and only with the provenance shown):\n${
      known || "- (none yet)"
    }\n\nWeb research this session: ${webResearch ? "yes" : "no — say so when it matters"}. If the answer isn't in the findings, they say they don't know yet and offer to check. Never answer from memory.`,
    messages: [
      {
        role: "user",
        content: `RECENT CONVERSATION:\n${chat.slice(-8).map((l) => `${l.speaker === "user" ? "User" : name(l.speaker)}: ${l.text}`).join("\n") || "(none)"}\n\nThe user now says: "${question}"\n\n${name(route.lead)} answers first${route.findingId ? ` (it's about their finding {${route.findingId}})` : ""}${route.also ? `; ${name(route.also)} can come in if it genuinely touches her beat` : ""}. 1–3 short spoken lines in total, grounded only in the findings above; say plainly what's unknown. If the user is asking the team to look into something new, the owner agrees and you fill in newMission.`,
      },
    ],
    schema: Answer,
    model: conversationModel(),
    thinking: "off",
    maxTokens: 700,
    effort: "low",
  });
  const corpus = [contextText(c), known, question, ...chat.map((l) => l.text)].join("\n");
  const lines = cleanLines(out?.lines, corpus);
  if (!lines.length) return null;
  const nm = out?.newMission;
  const who = nm?.researcherId.trim().toLowerCase();
  return {
    lines,
    newMission: nm && nm.question.trim() && isResearcherId(who) ? { researcherId: who, question: nm.question.trim() } : undefined,
  };
}

// ---- The wrap-up: what the research changed about the idea -----------------------

/** What the browser sends for the wrap-up (the findings as the team has them). */
export interface ConcludeInput {
  findings: { researcherId: string; statement: string; kind: string; provenance: string; polarity: string; dimension?: string; sourceTier?: string; quote?: string; source?: string; challenges?: string }[];
  contradictions: string[];
  synthesis?: { whatChanged: string[]; contradictsIdea: string[]; stillUnknown: string[]; biggestUnknown?: string };
  /** Numbered lists the write-up picks from (so it can't invent them). */
  openAssumptions: string[];
  openUnknowns: string[];
}

const ConcludeSchema = z.object({
  before: z.string().describe("one sentence: what the user believed about the idea before this research"),
  after: z.string().describe("one sentence: the refined belief now, given what the research found"),
  changes: z.array(z.string()).describe("2–5 short bullets: what the research changed in how the idea should be understood"),
  structureUpdate: z
    .object({
      headline: z.string(),
      understanding: z.string(),
      problem: z.string(),
      solution: z.string(),
      users: z.string(),
    })
    .describe("the idea's framing rewritten ONLY where the findings clearly change it (e.g. a different target user, a sharper problem); empty string = leave as is"),
  testedAssumptions: z
    .array(z.object({ index: z.number(), verdict: z.string().describe("holds | challenged | mixed"), note: z.string().describe("one short line: what the evidence showed") }))
    .describe("assumptions from the numbered list that the findings actually tested"),
  resolvedUnknowns: z.array(z.number()).describe("numbers of open questions the findings now answer"),
  newUnknowns: z.array(z.string()).describe("up to 3 of the biggest questions still open, as questions"),
  newRisks: z.array(z.object({ statement: z.string(), severity: z.string().describe("low | medium | high") })).describe("up to 3 risks the findings surfaced"),
  dimensionUpdates: z
    .array(z.object({ dimension: z.string(), state: z.string().describe("strong | some | weak | contradictory | unknown"), note: z.string() }))
    .describe("the parts of the idea whose evidence state the research changed, judged on ALL its findings (mixed evidence is 'some' or 'contradictory', never 'strong')"),
});

const VERDICTS = ["holds", "challenged", "mixed"] as const;
const STATES = ["strong", "some", "weak", "contradictory", "unknown"] as const;
const SEVERITIES = ["low", "medium", "high"] as const;
const DIMENSION_KEYS: string[] = DIMENSIONS.map((d) => d.key);

/** Map the model's picks back to the real statements; anything off-list is dropped. */
export function normalizeResearchConclusion(out: z.infer<typeof ConcludeSchema>, input: ConcludeInput, current: Record<string, string>): InvestigationResult {
  const pick = <T extends string>(list: readonly T[], v: string, fallback: T): T => ((list as readonly string[]).includes(v.trim().toLowerCase()) ? (v.trim().toLowerCase() as T) : fallback);
  const at = (list: string[], i: number) => (Number.isInteger(i) && i >= 1 && i <= list.length ? list[i - 1] : undefined);
  const structureUpdate: StructureUpdate = {};
  for (const k of STRUCTURE_FIELDS) {
    const v = out.structureUpdate?.[k]?.trim();
    if (v && v !== (current[k] ?? "").trim()) structureUpdate[k] = v;
  }
  const tested = new Map<string, { statement: string; verdict: AssumptionVerdict; note: string }>();
  for (const t of out.testedAssumptions ?? []) {
    const statement = at(input.openAssumptions, t.index);
    if (statement) tested.set(statement, { statement, verdict: pick(VERDICTS, t.verdict, "mixed"), note: t.note.trim() });
  }
  return {
    before: out.before.trim(),
    after: out.after.trim(),
    changes: out.changes.map((c) => c.trim()).filter(Boolean).slice(0, 5),
    newEvidence: [], // the findings already streamed in as evidence
    newAssumptions: [],
    newUnknowns: out.newUnknowns.map((q) => q.trim()).filter(Boolean).slice(0, 3),
    resolvedUnknowns: [...new Set(out.resolvedUnknowns.map((i) => at(input.openUnknowns, i)).filter((q): q is string => Boolean(q)))],
    newRisks: out.newRisks.filter((r) => r.statement.trim()).slice(0, 3).map((r) => ({ statement: r.statement.trim(), severity: pick(SEVERITIES, r.severity, "medium") })),
    dimensionUpdates: out.dimensionUpdates
      .filter((d) => DIMENSION_KEYS.includes(d.dimension.trim()))
      .map((d) => ({ dimension: d.dimension.trim() as DimensionKey, state: pick(STATES, d.state, "some"), note: d.note.trim() || undefined })),
    sources: [],
    structureUpdate: Object.keys(structureUpdate).length ? structureUpdate : undefined,
    testedAssumptions: tested.size ? [...tested.values()] : undefined,
  };
}

export async function liveResearchConclude(c: ResearchContext, input: ConcludeInput): Promise<InvestigationResult | null> {
  const numbered = (xs: string[]) => (xs.length ? xs.map((x, i) => `${i + 1}. ${x}`).join("\n") : "(none)");
  const findings = input.findings
    .map(
      (f) =>
        `- [${f.researcherId}; ${f.kind}; ${f.provenance}${f.sourceTier ? `; ${f.sourceTier} source` : ""}; ${f.polarity}${f.dimension ? `; ${f.dimension}` : ""}] ${f.statement}${
          f.quote ? ` (source says: "${f.quote}"${f.source ? `, ${f.source}` : ""})` : ""
        }${f.challenges ? ` (challenges: ${f.challenges})` : ""}`,
    )
    .join("\n");
  const syn = input.synthesis;
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNEW WHEN THEY STARTED:\n${contextText(c)}`,
    messages: [
      {
        role: "user",
        content: [
          `The research is over and the user is leaving the office. Write up what the research changed about their idea — like the "see what changed" after a conversation, but grounded ONLY in the findings below. Never state anything the findings don't support; weigh sources by tier (community posts show pain and language, not scale); mixed evidence stays mixed; don't overclaim.`,
          `THE FINDINGS:\n${findings || "(none)"}`,
          input.contradictions.length ? `CONTRADICTIONS:\n${input.contradictions.map((x) => `- ${x}`).join("\n")}` : "",
          syn
            ? `THE TEAM'S SYNTHESIS:\nWhat changed: ${syn.whatChanged.join(" | ") || "—"}\nWhat contradicts the idea: ${syn.contradictsIdea.join(" | ") || "—"}\nStill unknown: ${syn.stillUnknown.join(" | ") || "—"}`
            : "",
          `THE USER'S OPEN ASSUMPTIONS (pick by number the ones the findings actually tested):\n${numbered(input.openAssumptions)}`,
          `THE USER'S OPEN QUESTIONS (pick by number only the ones the findings now answer):\n${numbered(input.openUnknowns)}`,
          `Reframe the idea (structureUpdate) only where the findings clearly change it — a different or narrower target user, a sharper problem, a different angle on the solution — in the user's language, one or two sentences each; leave a field empty to keep it.`,
        ]
          .filter(Boolean)
          .join("\n\n"),
      },
    ],
    schema: ConcludeSchema,
    maxTokens: 3000,
    effort: "medium",
    thinking: "off",
    // Judgement about what the evidence means: the research model.
    model: researchModel(),
  });
  if (!out) return null;
  const current = { headline: c.idea.headline, understanding: c.idea.understanding, problem: c.idea.problem, solution: c.idea.solution, users: c.idea.users };
  return normalizeResearchConclusion(out, input, current);
}
