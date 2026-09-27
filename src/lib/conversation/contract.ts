import { docsContext } from "../docs";
import type { InvestigatorSpec } from "../investigators";
import { DIMENSIONS, EVIDENCE_STATE_META, PROVENANCE_LABELS, type ChatMessage, type CustomerTrio, type Idea, type InvestigationResult, type FounderThesis, type FounderUnknown, type PitchChange, type SmePerspective, type TableNote } from "../types";
import { getPersona } from "../personas";
import { topFindings } from "../research/director";
import { caseHighlights } from "./table";
import { confidentClaims } from "../confident";
import { castAs } from "../buddies";

/** Wire contract between the client, the API route, and the engines. */

/** "farewell": you're heading off (e.g. to meet the mentor) and they say goodbye. */
export type ConverseAction = "open" | "reply" | "farewell" | "conclude";

export interface ConverseRequest {
  action: ConverseAction;
  personaId: string;
  /** A trimmed, PII-redacted idea snapshot (client redacts before sending). */
  idea: IdeaSnapshot;
  messages: ChatMessage[];
  /** Customer panel: which private call this is (only that call's lines are sent), and who the three are. */
  thread?: "mira" | "asha" | "rohan";
  customers?: CustomerTrio;
  /** The Investor Team's shared memory: what's been tracked at the table, and the pitch as it stands. */
  table?: TableState;
  /** An investigator you created (for "inv-…" persona ids): who they are travels with the request. */
  investigator?: InvestigatorSpec;
}

/** What the Investor Team keeps on the napkin as the conversation goes. */
export interface TableState {
  notes: TableNote[];
  /** The pitch as it currently reads ("" before it's taken shape). */
  pitch: string;
  /** The Potential Cofounders: open founder unknowns, and the founder thesis so far. */
  unknowns?: FounderUnknown[];
  thesis?: FounderThesis;
}

/** The minimal idea context a persona needs — never the whole store. */
export interface IdeaSnapshot {
  mode: Idea["mode"];
  /** What the user originally told us, in their own words. */
  pitch: string;
  headline: string;
  understanding: string;
  problem: string;
  solution: string;
  users: string;
  domain: string;
  openUnknowns: string[];
  openAssumptions: string[];
  /**
   * Everything learned so far (the Observatory, tested assumptions, past
   * conversations, the research report with its sources). Only sent in the
   * conversation you choose to have, not everywhere.
   */
  knowledge?: string;
  /** Digests of the documents the founder shared (every one was read in full). */
  documents?: string;
  /** The research team has reported (so a persona can start from their report). */
  hasResearch?: boolean;
  /**
   * The founder's most certain claims, in their own words (from their idea and
   * everything they've said in chats): where the unexamined assumptions hide.
   */
  confident?: string[];
  /** For the SME: whose lived experience she brings to this idea. */
  sme?: Pick<SmePerspective, "role" | "experience">;
}

export interface ConverseResponse {
  /** New persona messages to append (for open/reply). */
  messages?: ChatMessage[];
  /** For the "conclude" action. */
  result?: InvestigationResult;
  /** True when a live model/research was used; false = local reasoning engine. */
  live: boolean;
  /** True when web research was actually performed with real sources. */
  researched: boolean;
  /** Any non-fatal notices (e.g., "research unavailable", "PII redacted"). */
  notices?: string[];
  /**
   * A natural stopping point the persona noticed: someone else would help more
   * ("refer"), or you're going round in circles ("pause"). Only ever an offer:
   * you can always keep talking.
   */
  suggestion?: ConversationSuggestion;
  /** The Investor Team: new notes this turn, and the pitch if it genuinely moved. */
  table?: { notes: TableNote[]; pitch?: PitchChange; unknowns?: FounderUnknown[]; thesis?: FounderThesis };
}

export interface ConversationSuggestion {
  kind: "refer" | "pause";
  /** Who they'd send you to (a persona id), for "refer". */
  personaId?: string;
  /** Why, in a few words (shown on the offer). */
  reason: string;
}

export function ideaToSnapshot(idea: Idea, opts: { withKnowledge?: boolean } = {}): IdeaSnapshot {
  const knowledge = opts.withKnowledge ? ideaKnowledge(idea) : "";
  return {
    ...(knowledge ? { knowledge, hasResearch: Boolean(latestResearch(idea)) } : {}),
    ...(docsContext(idea.documents) ? { documents: docsContext(idea.documents) } : {}),
    ...(() => {
      const yours = idea.conversations.flatMap((c) => c.messages.filter((m) => m.role === "user").map((m) => m.content));
      const confident = confidentClaims([idea.rawInput, ...yours]).map((c) => c.claim);
      return confident.length ? { confident } : {};
    })(),
    mode: idea.mode,
    pitch: idea.rawInput,
    headline: idea.structure.headline,
    understanding: idea.structure.understanding,
    problem: idea.structure.problem,
    solution: idea.structure.solution,
    users: idea.structure.users,
    domain: idea.structure.domain,
    openUnknowns: idea.unknowns.filter((u) => !u.resolved).map((u) => u.question),
    openAssumptions: idea.assumptions
      .filter((a) => !a.tested)
      .map((a) => a.statement),
  };
}

/** The latest research session that found anything. */
function latestResearch(idea: Idea) {
  return [...(idea.research ?? [])].reverse().find((r) => r.findings.length > 0);
}

/** Roughly 1,500 tokens: enough to carry what's known without flooding the conversation. */
const KNOWLEDGE_LIMIT = 8000;

/**
 * What's known so far, compactly: how solid each part of the idea is, what
 * testing the assumptions showed, what past conversations changed, and the
 * research team's report with its key findings and their sources.
 */
export function ideaKnowledge(idea: Idea): string {
  const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);
  const host = (url?: string) => {
    try {
      return url ? new URL(url).hostname.replace(/^www\./, "") : "";
    } catch {
      return "";
    }
  };
  const sections: string[] = [];

  const known = DIMENSIONS.map((d) => ({ d, rec: idea.dimensions[d.key] })).filter(({ rec }) => rec && rec.state !== "unknown");
  if (known.length)
    sections.push(`HOW SOLID EACH PART IS:\n${known.map(({ d, rec }) => `- ${d.label}: ${EVIDENCE_STATE_META[rec.state].label}${rec.note ? ` (${clip(rec.note, 120)})` : ""}`).join("\n")}`);

  const tested = idea.assumptions.filter((a) => a.tested);
  if (tested.length)
    sections.push(`ASSUMPTIONS TESTED:\n${tested.slice(-8).map((a) => `- ${a.statement} → ${a.verdict ?? "tested"}${a.note ? ` (${clip(a.note, 140)})` : ""}`).join("\n")}`);

  // The pitch as the Investor Team last left it, and where the business case stood.
  const pitch = idea.pitchHistory?.[idea.pitchHistory.length - 1];
  if (pitch) sections.push(`THE PITCH AS IT STANDS (built with the Investor Team; not proof of anything): "${clip(pitch.text, 300)}"`);
  const bc = [...idea.conversations].reverse().find((c) => c.endedAt && c.result?.businessCase)?.result?.businessCase;
  const hl = bc ? caseHighlights(bc) : null;
  if (hl)
    sections.push(
      `THE BUSINESS CASE SNAPSHOT (Investor Team; no verdict):\n${[
        hl.customer && `- Target customer: ${clip(hl.customer, 200)}`,
        hl.assumption && `- Key assumption: ${clip(hl.assumption, 160)}`,
        hl.risk && `- Biggest risk: ${clip(hl.risk, 160)}`,
        hl.experiment && `- Next experiment: ${clip(hl.experiment, 160)}`,
      ]
        .filter(Boolean)
        .join("\n")}`,
    );

  const talks = idea.conversations.filter((c) => c.endedAt && c.result?.after);
  if (talks.length)
    sections.push(`WHAT PAST CONVERSATIONS CHANGED:\n${talks.slice(-5).map((c) => `- With ${getPersona(c.personaId)?.name ?? c.personaName ?? c.personaId}: ${clip(c.result!.after, 200)}`).join("\n")}`);

  // What was actually said, so people can disagree with each other (and with you) by name.
  const said = idea.conversations.filter((c) => c.messages.some((m) => m.role === "persona")).slice(-5);
  if (said.length) {
    const lines = ["WHAT WAS SAID IN EARLIER CONVERSATIONS (their own words; you may disagree with any of it, by name):"];
    for (const c of said) {
      const who = getPersona(c.personaId)?.name ?? c.personaName ?? c.personaId;
      const yours = c.messages.filter((m) => m.role === "user").map((m) => m.content);
      const sure = confidentClaims(yours, 2).map((x) => x.claim);
      const your = (sure.length ? sure : [...yours].sort((a, b) => b.length - a.length).slice(0, 1)).map((t) => `  - You said: "${clip(t, 180)}"`);
      const theirs = c.messages
        .filter((m) => m.role === "persona" && m.content.length >= 40)
        .sort((a, b) => b.content.length - a.content.length)
        .slice(0, 2)
        .map((m) => `  - ${(m.speaker && castAs(m.speaker)?.name) || who}: "${clip(m.content, 200)}"`);
      if (your.length || theirs.length) lines.push(`- With ${who}:`, ...your, ...theirs);
    }
    if (lines.length > 1) sections.push(lines.join("\n"));
  }

  const r = latestResearch(idea);
  const brief = r?.problemBrief;
  if (brief) {
    // Naya's read on who has the problem (what the evidence points toward, never "the target customer").
    const lines = ["WHO HAS THE PROBLEM (Naya's brief, from the research; strength in brackets):"];
    if (brief.leaning) lines.push(`Leaning [${brief.leaning.strength}]: ${clip(brief.leaning.text, 220)}`);
    for (const k of ["who", "howOften", "today", "whyNot"] as const) {
      const p = brief.answers[k];
      if (p.strength !== "unknown") lines.push(`- ${k === "who" ? "Who" : k === "howOften" ? "How often" : k === "today" ? "Today" : "Why not solved"} [${p.strength}]: ${clip(p.text, 160)}`);
    }
    if (brief.segments.length) lines.push(`Segments: ${brief.segments.slice(0, 4).map((x) => `${x.segment} [${x.evidence}]`).join("; ")}`);
    if (brief.unknowns.length) lines.push(`Unknown: ${brief.unknowns.slice(0, 3).map((x) => clip(x, 120)).join(" | ")}`);
    sections.push(lines.join("\n"));
  }
  if (r) {
    const syn = r.synthesis;
    const lines = [`THE RESEARCH TEAM'S REPORT (${r.webResearch ? "with live web research" : "no web research: reasoning from your notes only"}):`];
    if (syn?.whatChanged.length) lines.push(`What changed: ${syn.whatChanged.slice(0, 4).map((x) => clip(x, 160)).join(" | ")}`);
    if (syn?.contradictsIdea.length) lines.push(`What contradicts the idea: ${syn.contradictsIdea.slice(0, 3).map((x) => clip(x, 160)).join(" | ")}`);
    if (syn?.stillUnknown.length) lines.push(`Still unknown: ${syn.stillUnknown.slice(0, 3).map((x) => clip(x, 140)).join(" | ")}`);
    const top = topFindings(r, 8);
    if (top.length) {
      lines.push("Key findings (sourced ones cite real sources; the rest are the team's reasoning):");
      for (const f of top) {
        const src = r.sources.find((x) => x.id === f.sourceIds[0]);
        const where = host(src?.url);
        lines.push(
          `- [${PROVENANCE_LABELS[f.provenance]}${f.sourceTier ? `, ${f.sourceTier} source` : ""}] ${clip(f.statement, 220)}${f.quote ? ` — "${clip(f.quote, 140)}"` : ""}${where ? ` (${where})` : ""}`,
        );
      }
    }
    sections.push(lines.join("\n"));
  }

  const risks = idea.risks.slice(-5);
  if (risks.length) sections.push(`KNOWN RISKS:\n${risks.map((x) => `- (${x.severity}) ${clip(x.statement, 160)}`).join("\n")}`);

  // Most recent first to go if it's too long: keep the research and what's known.
  let out = sections.join("\n\n");
  if (out.length > KNOWLEDGE_LIMIT) out = `${out.slice(0, KNOWLEDGE_LIMIT - 1).trim()}…`;
  return out;
}

