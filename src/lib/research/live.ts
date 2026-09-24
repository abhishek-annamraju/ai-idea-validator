import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { claude, claudeAvailable, claudeModel, completeJSON } from "../ai/claude";
import { contextText } from "./context";
import type { DraftFinding, MissionOutput } from "./director";
import type { DraftLine, TeamAnswer } from "./fallback";
import { RESEARCH_TEAM, SIGNAL_SCAN, isResearcherId, type ResearcherId } from "./team";
import type { ResearchContext, ResearchMission } from "./types";
import { researchEnabled } from "./webSearch";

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
  (r) => `- ${r.name} (id "${r.id}"), ${r.title}: "${r.pitch}" ${r.personality} Owns: ${r.owns.join(", ")}.`,
).join("\n");

const TEAM_SYSTEM = `You write for a three-person investigative research team the user has hired to investigate their idea. They are colleagues, not three chatbots: they know what the others are investigating, share discoveries, challenge each other, notice contradictions, avoid duplicating each other's work, and occasionally say "I'll check that with Nadia".

The team:
${TEAM}

Evidence discipline (non-negotiable):
- Never invent sources, competitors, companies, statistics, quotes, customer opinions, prices or market sizes.
- Every external factual claim needs a real source. Without one, it isn't said.
- Keep FACT / SOURCE CLAIM / USER STATEMENT / USER ASSUMPTION / AI INFERENCE / UNKNOWN clearly apart.
- When evidence conflicts, show the conflict. Don't manufacture certainty.
- Never decide for the user; never give a verdict on the idea.
- Talk to the user as "you". Warm, curious, precise; short sentences; no corporate tone.`;

const Lines = z.object({
  lines: z.array(z.object({ speaker: z.string().describe('"problem", "business" or "technology"'), text: z.string() })),
});

function cleanLines(lines: { speaker: string; text: string }[] | undefined): DraftLine[] {
  return (lines ?? [])
    .filter((l) => isResearcherId(l.speaker.trim().toLowerCase()) && l.text.trim())
    .map((l) => ({ speaker: l.speaker.trim().toLowerCase() as ResearcherId, text: l.text.trim() }))
    .slice(0, 10);
}

// ---- The meeting ----------------------------------------------------------------

export async function liveMeetingOpen(c: ResearchContext, web: boolean): Promise<DraftLine[] | null> {
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}`,
    messages: [
      {
        role: "user",
        content: `[The user just joined the team's workspace. Write the start of the meeting.]
First, each researcher says in one or two sentences what they're particularly interested in investigating, referring to what's already known (earlier conversations, assumptions, unknowns) — like colleagues talking the idea over. Then each turns to the user with one short question inviting their input (what they want looked at / what they've always wondered about the market / what we might be getting wrong technically).${web ? "" : "\nLive web search is NOT available right now: one of them says so plainly, and that they'll be clear about what they can't check."}
6–7 lines in total, in order.`,
      },
    ],
    schema: Lines,
    maxTokens: 1500,
    effort: "low",
  });
  const lines = cleanLines(out?.lines);
  return lines.length >= 3 ? lines : null;
}

const MeetingReply = z.object({
  lines: z.array(z.object({ speaker: z.string(), text: z.string() })),
  priorities: z.array(z.string()).describe("what the user asked the team to look into, each as a short research question; empty if nothing specific"),
});

export async function liveMeetingReply(
  c: ResearchContext,
  userText: string,
  web: boolean,
): Promise<{ lines: DraftLine[]; priorities: string[] } | null> {
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}`,
    messages: [
      {
        role: "user",
        content: `[In the meeting, the team asked the user what they'd like investigated. The user answered:]\n"${userText}"\n\nExtract the user's research priorities (short questions). Then write the team's reply: whoever owns each priority acknowledges it naturally and says how it changes what they'll do; then each researcher states their plan in one sentence (conversational, not a list); then one of them closes with "Alright. Give us a little while."${web ? "" : " (Web search is off, so anything they can't verify will stay an open question; one of them may say so briefly.)"}`,
      },
    ],
    schema: MeetingReply,
    maxTokens: 1500,
    effort: "low",
  });
  const lines = cleanLines(out?.lines);
  if (lines.length < 3) return null;
  return { lines, priorities: (out?.priorities ?? []).map((p) => p.trim()).filter(Boolean).slice(0, 5) };
}

// ---- Missions: search worker ------------------------------------------------------

export interface SearchNotes {
  notes: string;
  sources: { title: string; url: string }[];
  queries: string[];
}

function missionBrief(m: ResearchMission): string {
  const who = m.researcherIds.map((id) => RESEARCH_TEAM.find((r) => r.id === id)!.name).join(", ");
  if (m.step === 0) {
    return `JOINT MISSION (${who} together) — ${SIGNAL_SCAN.title}: "${SIGNAL_SCAN.mission}"\nWork out: ${SIGNAL_SCAN.questions.map((q) => `${q.label} (${q.question})`).join("; ")}.`;
  }
  return `MISSION for ${who}: ${m.question}\nWhy: ${m.why}`;
}

export async function liveMissionSearch(
  c: ResearchContext,
  m: ResearchMission,
  teamSoFar: { researcherId: string; statement: string }[],
): Promise<SearchNotes | null> {
  const client = claude();
  if (!client || !researchEnabled()) return null;
  const system = `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}\n\nWHAT THE TEAM HAS FOUND SO FAR (don't repeat it; build on it or challenge it):\n${
    teamSoFar.map((f) => `- [${f.researcherId}] ${f.statement}`).join("\n") || "- (nothing yet)"
  }`;
  const tools: Anthropic.ToolUnion[] = [{ type: "web_search_20260209", name: "web_search", max_uses: m.step === 0 ? 5 : 3 }];
  const messages: Anthropic.MessageParam[] = [
    {
      role: "user",
      content: `${missionBrief(m)}\n\nSearch the web and write concise research notes: what you found (with citations), where people talk about it and how they describe it, competitors or substitutes you can cite, what you looked for and did NOT find, and anything surprising that might change the idea. Only state what your sources support.`,
    },
  ];
  try {
    let res = await client.messages.create({ model: claudeModel(), max_tokens: 4000, system, tools, messages });
    // Server-tool turns can pause; resume once.
    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content });
      res = await client.messages.create({ model: claudeModel(), max_tokens: 4000, system, tools, messages });
    }
    if (res.stop_reason === "refusal") return null;
    const notes: string[] = [];
    const sources = new Map<string, { title: string; url: string }>();
    const queries: string[] = [];
    for (const block of res.content) {
      if (block.type === "text") {
        notes.push(block.text);
        for (const cite of block.citations ?? []) {
          if (cite.type === "web_search_result_location") sources.set(cite.url, { title: cite.title || cite.url, url: cite.url });
        }
      } else if (block.type === "server_tool_use" && block.name === "web_search") {
        const q = (block.input as { query?: unknown })?.query;
        if (typeof q === "string") queries.push(q);
      } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        // (errors arrive as an object, not a list, and are skipped)
        for (const r of block.content) if (!sources.has(r.url)) sources.set(r.url, { title: r.title || r.url, url: r.url });
      }
    }
    return { notes: notes.join("\n").trim(), sources: [...sources.values()].slice(0, 12), queries };
  } catch {
    return null;
  }
}

// ---- Missions: extraction worker ---------------------------------------------------

const MissionSchema = z.object({
  findings: z.array(
    z.object({
      researcherId: z.string().describe('"problem", "business" or "technology" — whose finding it is'),
      statement: z.string().describe("the finding in one plain sentence (under 30 words)"),
      detail: z.string().describe("one or two sentences of context, or empty"),
      kind: z.string().describe("signal | pattern | competitor | substitute | money | dependency | risk | gap | lead | unknown"),
      provenance: z.string().describe("source | user_statement | ai_inference | assumption | unknown  (source ONLY with sourceIndexes)"),
      polarity: z.string().describe("supporting | contradictory | neutral — relative to the idea"),
      dimension: z
        .string()
        .describe("problem_severity | user_need | willingness_to_pay | competition | differentiation | technical_feasibility | economics | market_opportunity | regulatory_risk | evidence_quality"),
      sourceIndexes: z.array(z.number()).describe("indexes into the numbered SOURCES list that support this; empty if none"),
      confidence: z.string().describe("low | medium | high"),
      surprising: z.boolean(),
      challenges: z.string().describe("the assumption or belief this challenges, or empty"),
      signal: z.string().describe("for the joint signal scan only: conversation | tribe | words | signal | outside | clue; otherwise empty"),
    }),
  ),
  moments: z
    .array(
      z.object({
        lines: z.array(z.object({ researcherId: z.string(), text: z.string() })),
        aboutFindings: z.array(z.number()).describe("indexes into findings"),
      }),
    )
    .describe("researchers talking to each other — ONLY when it produces a genuine cross-domain insight; usually empty or one"),
  rabbitHoles: z
    .array(z.object({ researcherId: z.string(), title: z.string(), why: z.string(), question: z.string(), valuable: z.boolean() }))
    .describe("at most one: something off-plan that could materially change the idea; usually empty"),
});

export async function liveMissionExtract(
  c: ResearchContext,
  m: ResearchMission,
  search: SearchNotes | null,
  teamSoFar: { researcherId: string; statement: string }[],
): Promise<MissionOutput | null> {
  const sources = search?.sources ?? [];
  const web = Boolean(search && sources.length);
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}`,
    messages: [
      {
        role: "user",
        content: [
          missionBrief(m),
          web
            ? `RESEARCH NOTES (from web search):\n${search!.notes}\n\nSOURCES:\n${sources.map((s, i) => `[${i}] ${s.title} — ${s.url}`).join("\n")}`
            : "There was NO web search for this mission. You cannot state anything about the outside world: findings may only be the team's reasoning (ai_inference), the user's own words (user_statement), untested assumptions (assumption), or explicit open questions (unknown), plus leads on exactly what would settle them. No company names, no numbers, no prices.",
          `WHAT TEAMMATES FOUND SO FAR (link to them, challenge them, don't duplicate them):\n${teamSoFar.map((f, i) => `(${i}) [${f.researcherId}] ${f.statement}`).join("\n") || "(nothing yet)"}`,
          `Turn this into 2–6 findings with the most information value (what changes the idea, challenges an assumption, surprises, contradicts, reveals a gap or a risk, or reduces a big uncertainty). ${
            m.step === 0 ? "This is the joint signal scan: findings can come from any of the three, and tag each with the signal question it answers." : "Findings belong to the mission's owner unless a teammate genuinely contributed."
          } Add a team moment only when researchers connect findings across domains. Add a rabbit hole only if something off-plan could materially change the idea.`,
        ].join("\n\n"),
      },
    ],
    schema: MissionSchema,
    maxTokens: 4000,
    effort: "medium",
  });
  if (!out) return null;
  const findings: DraftFinding[] = out.findings.map((f) => ({
    researcherId: f.researcherId.trim().toLowerCase(),
    statement: f.statement,
    detail: f.detail,
    kind: f.kind,
    provenance: f.provenance,
    polarity: f.polarity,
    dimension: f.dimension,
    // only indexes that exist
    sourceIndexes: web ? f.sourceIndexes.filter((i) => Number.isInteger(i) && i >= 0 && i < sources.length) : [],
    confidence: f.confidence,
    surprising: f.surprising,
    challenges: f.challenges,
    signal: f.signal,
  }));
  const rh = out.rabbitHoles[0];
  return {
    findings,
    sources: web ? sources : [],
    moments: out.moments.map((mo) => ({
      lines: mo.lines.map((l) => ({ researcherId: l.researcherId.trim().toLowerCase(), text: l.text })),
      aboutFindings: mo.aboutFindings,
    })),
    rabbitHole: rh ? { ...rh, researcherId: rh.researcherId.trim().toLowerCase() } : undefined,
    queries: search?.queries,
    webResearch: web,
  };
}

// ---- Talking to the team -----------------------------------------------------------

const Answer = z.object({
  lines: z.array(z.object({ speaker: z.string(), text: z.string() })),
  newMission: z
    .object({ researcherId: z.string(), question: z.string() })
    .describe('if the user asked the team to look into something new: who takes it and the question; otherwise empty strings'),
});

export async function liveAsk(
  c: ResearchContext,
  findings: { id: string; researcherId: string; statement: string; provenance: string; sources: string[] }[],
  chat: { speaker: string; text: string }[],
  question: string,
  route: { lead: ResearcherId; also?: ResearcherId; findingId?: string },
  webResearch: boolean,
): Promise<TeamAnswer | null> {
  const name = (id: string) => RESEARCH_TEAM.find((r) => r.id === id)?.name ?? id;
  const out = await completeJSON({
    system: `${TEAM_SYSTEM}\n\nWHAT THE TEAM KNOWS ALREADY:\n${contextText(c)}\n\nTHE TEAM'S FINDINGS (answer from these; cite the provenance honestly):\n${
      findings.map((f) => `- {${f.id}} [${name(f.researcherId)}; ${f.provenance}${f.sources.length ? `; sources: ${f.sources.join(", ")}` : ""}] ${f.statement}`).join("\n") || "- (none yet)"
    }\n\nWeb research this session: ${webResearch ? "yes" : "no — say so when it matters"}.`,
    messages: [
      {
        role: "user",
        content: `RECENT CONVERSATION:\n${chat.slice(-8).map((l) => `${l.speaker === "user" ? "User" : name(l.speaker)}: ${l.text}`).join("\n") || "(none)"}\n\nThe user now says: "${question}"\n\n${name(route.lead)} answers first${route.findingId ? ` (it's about their finding {${route.findingId}})` : ""}${route.also ? `; ${name(route.also)} can come in if it genuinely touches their work` : ""}. 1–3 short spoken lines in total, grounded in the findings above; say plainly what's unknown. If the user is asking the team to look into something new, the owner agrees and you fill in newMission.`,
      },
    ],
    schema: Answer,
    maxTokens: 1200,
    effort: "low",
  });
  const lines = cleanLines(out?.lines);
  if (!lines.length) return null;
  const nm = out?.newMission;
  const who = nm?.researcherId.trim().toLowerCase();
  return {
    lines,
    newMission: nm && nm.question.trim() && isResearcherId(who) ? { researcherId: who, question: nm.question.trim() } : undefined,
  };
}
