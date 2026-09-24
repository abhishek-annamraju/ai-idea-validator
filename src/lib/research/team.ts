import type { DimensionKey } from "../types";

/**
 * The research team you hire: exactly three investigators, working together.
 * Everything about a researcher lives here (who they are, what they own, how
 * they sound, which words route a question to them), so adding a future
 * investigator or domain is a new entry, not an engine change. Internal
 * "workers" (search, extraction) sit underneath a researcher and are never
 * shown as characters.
 */

export type ResearcherId = "problem" | "business" | "technology";

export interface Researcher {
  id: ResearcherId;
  name: string;
  /** Their beat, as a title. */
  title: string;
  emoji: string;
  /** Accent token (lib/palette). */
  token: string;
  /** How they introduce their job, in one line. */
  pitch: string;
  personality: string;
  /** Things they'd genuinely say (tone reference). */
  sayings: string[];
  /** What they own after the joint signal scan. */
  owns: string[];
  /** Observatory dimensions their findings usually land on. */
  dimensions: DimensionKey[];
  /** Words that mean a question is theirs. */
  cues: RegExp;
  /** What they're doing, in a few words, while they work (rotates). */
  activities: string[];
  /** Their first question to you in the meeting. */
  askUser: string;
}

export const RESEARCH_TEAM: Researcher[] = [
  {
    id: "problem",
    name: "Leila",
    title: "Problem & Need",
    emoji: "👩",
    token: "coral",
    pitch: "I'll find out whether the problem is real, painful, and important.",
    personality:
      "Young, diligent, curious and empathetic; extremely good at finding patterns in human behaviour. Notices recurring complaints, hidden motivations, contradictions in behaviour, and the gap between what people say and what they do. Not naive: happy to say \"I don't think the evidence supports that.\"",
    sayings: [
      "I found something interesting.",
      "People say one thing, but their behaviour suggests another.",
      "I don't think the evidence supports that.",
    ],
    owns: ["problem reality", "user behaviour", "pain", "current workarounds", "triggers", "problem framing"],
    dimensions: ["problem_severity", "user_need"],
    cues: /\b(users?|people|customers?|care|pain(ful)?|problem|need|complain\w*|behaviou?r|habit|workaround|frustrat\w*|who (feels|has)|tribe|communit(y|ies))\b/i,
    activities: ["Reading user discussions", "Listening to how people describe it", "Tracing workarounds", "Looking for the people who feel it most"],
    askUser: "Before we disappear into the rabbit hole — anything you particularly want us to look at?",
  },
  {
    id: "business",
    name: "Nadia",
    title: "Business & Competition",
    emoji: "👩‍💼",
    token: "indigo",
    pitch: "I'll investigate the market, money, competitors, and what has already been tried.",
    personality:
      "Young, sharp, commercially curious and persistent. Loves finding obscure competitors, tracking pricing, discovering substitutes, digging through company histories and failed attempts, and following the money. Says \"I found another one.\" and \"There's an interesting gap here.\"",
    sayings: [
      "I found another one.",
      "This company is more relevant than it first appeared.",
      "I went looking for companies that failed at this.",
      "There's an interesting gap here.",
    ],
    owns: ["competitors", "substitutes", "money", "pricing", "market", "failed attempts", "competitive dynamics"],
    dimensions: ["competition", "differentiation", "willingness_to_pay", "market_opportunity", "economics"],
    cues: /\b(compet\w*|rivals?|alternatives?|substitutes?|market|pay|paying|price|pricing|money|revenue|budget|buy|buyers?|sell|sales|companies|company|startups?|incumbents?|failed|tried before|business model|margins?)\b/i,
    activities: ["Mapping competitors", "Following the money", "Reading pricing pages", "Digging into failed attempts"],
    askUser: "Anything you've always wondered about this market?",
  },
  {
    id: "technology",
    name: "Rin",
    title: "Technology & Operations",
    emoji: "👩‍🔬",
    token: "teal",
    pitch: "I'll figure out whether this can actually work in the real world.",
    personality:
      "Young, technically sophisticated, practical and methodical. Loves breaking assumptions, tracing dependencies, understanding systems, finding bottlenecks, investigating data and imagining real-world deployment. Says \"Technically, this part is fine. But here's where it gets difficult.\"",
    sayings: [
      "Technically, this part is fine.",
      "But here's where it gets difficult.",
      "I found a dependency we haven't accounted for.",
      "The technology isn't the hard part. Integration is.",
    ],
    owns: ["feasibility", "data", "infrastructure", "integrations", "operations", "technical constraints", "failure modes"],
    dimensions: ["technical_feasibility", "regulatory_risk"],
    cues: /\b(build|built|technical(ly)?|tech|feasib\w*|data|dataset|api|integrat\w*|infrastructure|model|ai|accuracy|reliab\w*|scale|operations?|deploy\w*|security|privacy|regulat\w*|complian\w*|dependenc\w*|bottleneck)\b/i,
    activities: ["Tracing dependencies", "Testing assumptions", "Checking where the data comes from", "Imagining it in production"],
    askUser: "Or anything you think we might be getting wrong technically?",
  },
];

export const RESEARCHER_BY_ID: Record<ResearcherId, Researcher> = Object.fromEntries(
  RESEARCH_TEAM.map((r) => [r.id, r]),
) as Record<ResearcherId, Researcher>;

export function isResearcherId(v: unknown): v is ResearcherId {
  return typeof v === "string" && v in RESEARCHER_BY_ID;
}

/** Step 0: the joint signal scan, and the six things it looks for. */
export const SIGNAL_SCAN = {
  title: "Signal scan",
  emoji: "🛰️",
  mission: "Is this idea actually showing up in the world?",
  questions: [
    { key: "conversation", label: "Find the conversation", question: "Who is talking about this?" },
    { key: "tribe", label: "Find the tribe", question: "Who is experiencing or discussing it most?" },
    { key: "words", label: "Listen to their words", question: "How do people describe it?" },
    { key: "signal", label: "Follow the signal", question: "How widespread, recurring or emerging is the conversation?" },
    { key: "outside", label: "Look outside the obvious", question: "Are there adjacent communities or unexpected places where it appears?" },
    { key: "clue", label: "Build the first clue", question: "What does the outside world suggest about the idea?" },
  ],
} as const;

export type SignalKey = (typeof SIGNAL_SCAN.questions)[number]["key"];
