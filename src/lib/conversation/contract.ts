import type {
  ChatMessage,
  Idea,
  InvestigationResult,
} from "../types";

/** Wire contract between the client, the API route, and the engines. */

/** "farewell": you're heading off (e.g. to meet the mentor) and they say goodbye. */
export type ConverseAction = "open" | "reply" | "farewell" | "conclude";

export interface ConverseRequest {
  action: ConverseAction;
  personaId: string;
  /** A trimmed, PII-redacted idea snapshot (client redacts before sending). */
  idea: IdeaSnapshot;
  messages: ChatMessage[];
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
}

export interface ConversationSuggestion {
  kind: "refer" | "pause";
  /** Who they'd send you to (a persona id), for "refer". */
  personaId?: string;
  /** Why, in a few words (shown on the offer). */
  reason: string;
}

export function ideaToSnapshot(idea: Idea): IdeaSnapshot {
  return {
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
