/**
 * What each node of the Observatory graph knows right now.
 *
 * Evidence states only move when a conversation or research produces evidence,
 * so a brand-new idea is honestly "unknown" everywhere. But it isn't *empty*:
 * you've already told us who it's for, the problem and the solution (your
 * take, untested), and structuring surfaced assumptions and open questions
 * that belong to specific parts of the idea. The graph shows those too, clearly
 * separated from evidence.
 */

import type { DimensionKey, EvidenceItem, EvidenceState, Idea, IdeaStructure } from "./types";

export type NodeKey =
  | "idea"
  | "users"
  | "problem"
  | "solution"
  | "economics"
  | "technology"
  | "competition"
  | "market"
  | "risks";

export interface NodeInfo {
  key: NodeKey;
  label: string;
  /** Dimensions whose evidence this node rolls up. */
  dims: DimensionKey[];
  /** Words that tie an assumption or open question to this part of the idea. */
  topics: RegExp;
  /** Where your own take on this lives in the structured idea, if anywhere. */
  take?: keyof IdeaStructure;
}

export const NODE_INFO: NodeInfo[] = [
  { key: "idea", label: "Your idea", dims: [], topics: /$^/ },
  { key: "users", label: "Users", dims: ["user_need"], topics: /\b(users?|customers?|people|audience|who\b|buyers?|patients?|parents?|students?|owners?)/i, take: "users" },
  { key: "problem", label: "Problem", dims: ["problem_severity"], topics: /\b(problem|pain|need|struggl|waste|frustrat|feel|care|hard|annoy)/i, take: "problem" },
  { key: "solution", label: "Solution", dims: ["differentiation"], topics: /\b(solution|feature|app|product|tool|platform|differen|better|switch)/i, take: "solution" },
  { key: "economics", label: "Economics", dims: ["economics", "willingness_to_pay"], topics: /\b(pay|price|pricing|cost|revenue|money|afford|margin|subscri|budget|free)/i },
  { key: "technology", label: "Technology", dims: ["technical_feasibility"], topics: /\b(tech|build|ai\b|model|data|integrat|feasib|accura|reliab|scale)/i },
  { key: "competition", label: "Competition", dims: ["competition"], topics: /\b(compet|alternative|already|exist|instead|rival|incumbent)/i },
  { key: "market", label: "Market", dims: ["market_opportunity"], topics: /\b(market|demand|grow|how many|size|niche|adopt)/i },
  { key: "risks", label: "Risks", dims: ["regulatory_risk"], topics: /\b(risk|regulat|legal|privacy|safety|liabil|complian|trust|harm|clinic)/i },
];

export type NodeKind = "evidence" | "take" | "questions" | "unexplored";

export interface NodeSummary {
  key: NodeKey;
  label: string;
  /** What the node is showing: real evidence, your untested take, open questions, or nothing yet. */
  kind: NodeKind;
  state: EvidenceState;
  evidence: EvidenceItem[];
  /** Your own take (from structuring), if this node has one. */
  take?: string;
  /** Untested assumptions and unresolved questions that belong here. */
  questions: string[];
}

function overallState(idea: Idea): EvidenceState {
  const states = Object.values(idea.dimensions).map((d) => d.state);
  if (states.includes("contradictory")) return "contradictory";
  if (states.every((s) => s === "unknown")) return "unknown";
  if (states.includes("strong")) return "strong";
  if (states.includes("some")) return "some";
  return "weak";
}

export function summarizeNode(idea: Idea, key: NodeKey): NodeSummary {
  const info = NODE_INFO.find((n) => n.key === key)!;
  const openAssumptions = idea.assumptions.filter((a) => !a.tested).map((a) => a.statement);
  const openQuestions = idea.unknowns.filter((u) => !u.resolved).map((u) => u.question);

  if (key === "idea") {
    const state = overallState(idea);
    return {
      key,
      label: info.label,
      kind: idea.evidence.length ? "evidence" : "take",
      state,
      evidence: idea.evidence,
      take: idea.structure.understanding,
      questions: [...openAssumptions, ...openQuestions],
    };
  }

  const recs = info.dims.map((d) => idea.dimensions[d]);
  const state: EvidenceState = recs.some((r) => r.state === "contradictory")
    ? "contradictory"
    : recs.find((r) => r.state !== "unknown")?.state ?? "unknown";
  const evidence = idea.evidence.filter((e) => e.dimension && info.dims.includes(e.dimension));
  const take = info.take ? cleanTake(idea.structure[info.take]) : undefined;
  const questions = [...openAssumptions, ...openQuestions].filter((q) => info.topics.test(q));

  const kind: NodeKind =
    evidence.length || state !== "unknown" ? "evidence" : take ? "take" : questions.length ? "questions" : "unexplored";
  return { key, label: info.label, kind, state, evidence, take, questions };
}

function cleanTake(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  // Placeholders from structuring aren't a take.
  if (!t || /^(unknown|not (yet )?(clear|specified|stated)|tbd|n\/a)\b/i.test(t)) return undefined;
  return t;
}

/** Short caption under a node. */
export function nodeCaption(s: NodeSummary, idea: Idea): string {
  if (s.key === "idea") {
    if (idea.evidence.length) return `${idea.evidence.length} evidence`;
    const a = idea.assumptions.filter((x) => !x.tested).length;
    return `${a} assumption${a === 1 ? "" : "s"}`;
  }
  if (s.kind === "evidence") return s.evidence.length ? `${s.evidence.length} pt${s.evidence.length > 1 ? "s" : ""}` : s.state;
  if (s.kind === "take") return "your take";
  if (s.kind === "questions") return `${s.questions.length} question${s.questions.length > 1 ? "s" : ""}`;
  return "not explored";
}

/**
 * The Observatory stays locked until you've actually talked to someone (in
 * practice, Kai & Maya), so a brand-new idea starts with one clear next step
 * instead of a wall of empty panels.
 */
export function observatoryUnlocked(idea: Pick<Idea, "conversations">): boolean {
  return idea.conversations.some((c) => Boolean(c.endedAt) || c.messages.some((m) => m.role === "user"));
}
