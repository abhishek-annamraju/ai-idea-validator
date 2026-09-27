/**
 * Core domain types for Entrepreneurial Investigator.
 *
 * The system helps a user *investigate* an idea rather than validate it. Every
 * claim carries provenance so an inference is never shown as a fact, and every
 * conclusion is traceable through the evidence graph.
 */

import type { ResearchSession } from "./research/types";

export type Mode = "hobby" | "venture" | "growth";

/** How a statement came to be known. Never conflate these in the UI. */
export type Provenance =
  | "fact" // externally verifiable, cited
  | "source" // an external source/citation
  | "user_statement" // the user said this
  | "ai_inference" // the system reasoned this
  | "assumption" // taken as true but untested
  | "simulated" // a simulated persona perspective, not real research
  | "customer_perspective" // what one (simulated) customer said: their view, never a fact about customers
  | "hypothesis" // something worth testing
  | "legal_question" // needs legal / regulatory verification: a question, never a confirmed restriction
  | "financial_assumption" // a number the business depends on that hasn't been validated
  | "unknown"; // explicitly not known

export const PROVENANCE_LABELS: Record<Provenance, string> = {
  fact: "Fact",
  source: "Source",
  user_statement: "You said",
  ai_inference: "What I think",
  assumption: "Assumption",
  simulated: "Simulated perspective",
  customer_perspective: "Customer perspective",
  hypothesis: "Hypothesis",
  legal_question: "Legal question",
  financial_assumption: "Financial assumption",
  unknown: "Unknown",
};

/** Qualitative confidence state for an evidence dimension. Never a % of success. */
export type EvidenceState =
  | "strong" // 🟢 strong evidence
  | "some" // 🟡 some evidence / uncertain
  | "weak" // 🟠 weak evidence
  | "contradictory" // 🔴 contradictory evidence
  | "unknown"; // ⚪ unknown

export const EVIDENCE_STATE_META: Record<
  EvidenceState,
  { glyph: string; label: string; token: string }
> = {
  strong: { glyph: "🟢", label: "Strong evidence", token: "moss" },
  some: { glyph: "🟡", label: "Some evidence", token: "amber" },
  weak: { glyph: "🟠", label: "Weak evidence", token: "terracotta" },
  contradictory: { glyph: "🔴", label: "Contradictory", token: "coral" },
  unknown: { glyph: "⚪", label: "Unknown", token: "stone" },
};

export type DimensionKey =
  | "problem_severity"
  | "user_need"
  | "willingness_to_pay"
  | "competition"
  | "differentiation"
  | "technical_feasibility"
  | "economics"
  | "market_opportunity"
  | "regulatory_risk"
  | "evidence_quality";

export interface DimensionMeta {
  key: DimensionKey;
  label: string;
  question: string;
  /** Which accent token represents this dimension's category. */
  token: string;
}

export const DIMENSIONS: DimensionMeta[] = [
  {
    key: "problem_severity",
    label: "Problem severity",
    question: "How painful is the problem, really?",
    token: "coral",
  },
  {
    key: "user_need",
    label: "User need",
    question: "Do the people we imagine actually want this?",
    token: "terracotta",
  },
  {
    key: "willingness_to_pay",
    label: "Willingness to pay",
    question: "Would someone actually pay for it?",
    token: "moss",
  },
  {
    key: "competition",
    label: "Competition",
    question: "What already solves this today?",
    token: "navy",
  },
  {
    key: "differentiation",
    label: "Differentiation",
    question: "Why choose this over the alternatives?",
    token: "indigo",
  },
  {
    key: "technical_feasibility",
    label: "Technical feasibility",
    question: "Can it actually be built and run?",
    token: "teal",
  },
  {
    key: "economics",
    label: "Economics",
    question: "Do the numbers work?",
    token: "moss",
  },
  {
    key: "market_opportunity",
    label: "Market opportunity",
    question: "Is the opportunity big enough to matter?",
    token: "amber",
  },
  {
    key: "regulatory_risk",
    label: "Regulatory risk",
    question: "What rules could get in the way?",
    token: "coral",
  },
  {
    key: "evidence_quality",
    label: "Evidence quality",
    question: "How good is the evidence, really?",
    token: "teal",
  },
];

export interface DimensionStateRecord {
  state: EvidenceState;
  /** Number of evidence points touching this dimension. */
  evidenceCount: number;
  note?: string;
  updatedAt?: number;
}

export type EvidencePolarity = "supporting" | "contradictory" | "neutral";

export interface Source {
  title: string;
  url?: string;
  note?: string;
}

export interface EvidenceItem {
  id: string;
  statement: string;
  provenance: Provenance;
  polarity: EvidencePolarity;
  dimension?: DimensionKey;
  /** Which persona surfaced this, if any. */
  personaId?: string;
  source?: Source;
  /** Further sources for the same claim (research findings can cite several). */
  moreSources?: Source[];
  /** What kind of source backs it (research playbook tiers). */
  sourceTier?: "primary" | "secondary" | "community" | "low";
  /** The verbatim excerpt the source was cited for. */
  quote?: string;
  createdAt: number;
}

export interface Assumption {
  id: string;
  statement: string;
  /** true once the user or evidence has tested it. */
  tested: boolean;
  /** What testing it showed, and why (e.g. from the research wrap-up). */
  verdict?: AssumptionVerdict;
  note?: string;
  createdAt: number;
  personaId?: string;
}

export type AssumptionVerdict = "holds" | "challenged" | "mixed";

export interface Unknown {
  id: string;
  question: string;
  resolved: boolean;
  createdAt: number;
  personaId?: string;
}

export interface Risk {
  id: string;
  statement: string;
  severity: "low" | "medium" | "high";
  createdAt: number;
  personaId?: string;
}

/** The evolving, structured interpretation of the idea. */
export interface IdeaStructure {
  headline: string;
  understanding: string;
  problem: string;
  solution: string;
  users: string;
  context: string;
  motivation: string;
  potentialValue: string;
  potentialMetrics: string[];
  /** Detected domain, drives Domain Expert persona adaptation. */
  domain: string;
}

export type ChatRole = "user" | "persona" | "system";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  /** For group personas (e.g. the buddies): which cast member said this. */
  speaker?: string;
  /** Facial expression the speaker wears for this line (see lib/buddies.ts). */
  emotion?: string;
  /** Customer panel: whose private call this line belongs to (each call only ever sees its own). */
  thread?: string;
  /** Optional provenance tags for individual claims within a persona message. */
  tags?: Provenance[];
  sources?: Source[];
  /** Documents you shared with this message (they're on the idea; this is the chip). */
  attachments?: import("./docs").Attachment[];
  createdAt: number;
}

export interface DimensionUpdate {
  dimension: DimensionKey;
  state: EvidenceState;
  note?: string;
}

/** The structured result of concluding a conversation. */
export interface InvestigationResult {
  before: string;
  after: string;
  changes: string[];
  newEvidence: EvidenceItem[];
  newAssumptions: string[];
  newUnknowns: string[];
  resolvedUnknowns: string[]; // by question text
  newRisks: { statement: string; severity: Risk["severity"] }[];
  dimensionUpdates: DimensionUpdate[];
  sources: Source[];
  nextRecommendation?: { personaId: string; reason: string };
  /** A reframing of the idea itself, where the evidence changes how it should read. */
  structureUpdate?: StructureUpdate;
  /** Assumptions the evidence tested, and what it showed. */
  testedAssumptions?: { statement: string; verdict: AssumptionVerdict; note: string }[];
  /** The Investor Team's synthesis of the business case, after a meaningful discussion. */
  businessCase?: BusinessCase;
  /** The Potential Cofounders' Founder Readiness Snapshot. */
  founderSnapshot?: FounderSnapshot;
  /** What an investigator you created leaves you with: only the outputs you asked for. */
  investigatorSnapshot?: InvestigatorSnapshot;
}

/** An investigator's wrap-up, shaped by what you asked them to produce. No score, no verdict. */
export interface InvestigatorSnapshot {
  /** Who wrote it (the investigator's name). */
  by: string;
  /** How it ends: a short takeaway, key discoveries, what changed… */
  end: string;
  takeaway?: string;
  sections: { key: string; label: string; items: string[] }[];
  /** The next investigation worth running. */
  next?: string;
}

/**
 * The Business Case Snapshot the Investor Team leaves you with. No score and no
 * verdict: what the case says, what it rests on, and what to test next.
 * (Older results used stronger / weaker / learned…: those fields stay readable.)
 */
export interface BusinessCase {
  /** Customer + problem + solution + why now. */
  thesis?: string;
  /** Primary segment + demographics + geography + user / buyer distinction, as far as the evidence goes. */
  targetCustomer?: string;
  valueProposition?: string;
  businessModel?: string;
  gtm?: string;
  market?: { known: string[]; estimates: string[]; unknowns: string[] };
  economics?: string[];
  /** Alternatives and differentiation. */
  competition?: string;
  legal?: { constraints: string[]; toVerify: string[] };
  keyAssumptions?: string[];
  contradictions?: string[];
  biggestRisks?: string[];
  /** Only evidence-backed conclusions. */
  believe?: string[];
  dontKnow?: string[];
  nextExperiments?: string[];
  /** The pitch as it now reads. */
  pitch: string;
  // Older snapshots.
  stronger?: string[];
  weaker?: string[];
  learned?: string[];
  stillUnknown?: string[];
  biggestAssumption?: string;
  biggestRisk?: string;
  nextTest?: string;
}

/** A founder-level question the Potential Cofounders keep open until it's answered (words, never scores). */
export interface FounderUnknown {
  id: string;
  question: string;
  /** Why it matters. */
  why: string;
  /** What we know so far. */
  evidence: string;
  /** What we currently believe. */
  belief: string;
  confidence: "low" | "some" | "fair";
  /** What would change our mind. */
  changeMind: string;
  /** The cheapest / fastest way to find out. */
  nextTest: string;
  /** Who raised it (cast id) or "you". */
  by: string;
  status: "open" | "answered";
  createdAt: number;
}

/** The living Founder Thesis, field by field (see lib/cofounders.ts THESIS_FIELDS). */
export type FounderThesis = Partial<Record<
  "building" | "forWhom" | "whyItMatters" | "mvp" | "howItWorks" | "tech" | "operating" | "company" | "geography" | "team" | "responsibilities" | "scaling" | "risks" | "assumptions" | "supporting" | "contradicting" | "unknowns",
  string
>>;

/** Where you'd stand as founders after a night on the terrace. No score, no verdict. */
export interface FounderSnapshot {
  building: string;
  forWhom: string;
  smallestVersion: string;
  howBuild: string;
  howOperate: string;
  companySetup: string[];
  team: string;
  responsibilities: string;
  couldBreak: string[];
  /** Only evidence-backed. */
  believe: string[];
  dontKnow: string[];
  changeMind: string[];
  /** 3–5 things we need to prove next. */
  proveNext: string[];
  /** One concrete, evidence-generating action. */
  nextExperiment: string;
  /** The founder thesis in a sentence or two. */
  thesis: string;
}

/** What the Investor Team keeps track of at the table (never silently turned into facts). */
export type NoteKind =
  | "fact"
  | "user_belief"
  | "assumption"
  | "inference"
  | "hypothesis"
  | "unknown"
  | "legal_question"
  | "financial_assumption"
  | "customer_perspective";

export const NOTE_KINDS: NoteKind[] = ["fact", "user_belief", "assumption", "financial_assumption", "legal_question", "hypothesis", "inference", "customer_perspective", "unknown"];

export const NOTE_LABELS: Record<NoteKind, string> = {
  fact: "Fact",
  user_belief: "Your belief",
  assumption: "Assumption",
  inference: "Inference",
  hypothesis: "Hypothesis",
  unknown: "Unknown",
  legal_question: "Legal question",
  financial_assumption: "Financial assumption",
  customer_perspective: "Customer perspective",
};

/** How a note reaches the Observatory. A "fact" only stays one with a source behind it. */
export const NOTE_PROVENANCE: Record<NoteKind, Provenance> = {
  fact: "source",
  user_belief: "user_statement",
  assumption: "assumption",
  inference: "ai_inference",
  hypothesis: "hypothesis",
  unknown: "unknown",
  legal_question: "legal_question",
  financial_assumption: "financial_assumption",
  customer_perspective: "customer_perspective",
};

export interface TableNote {
  id: string;
  kind: NoteKind;
  text: string;
  /** Who at the table raised it (cast id), or "you". */
  by: string;
  sources?: Source[];
  createdAt: number;
}

/** How the business thesis moved, and on what basis (the original idea is never rewritten). */
export interface PitchChange {
  /** The current business thesis, in a sentence or two. */
  text: string;
  /** What changed from the version before. */
  changed?: string;
  /** Why it changed. */
  why?: string;
  /** What supports the change ("no evidence yet: your belief" when nothing does). */
  evidence?: string;
  /** What it still assumes. */
  assumptions?: string[];
}

/** One version of the pitch, as it evolved. */
export interface PitchVersion extends PitchChange {
  createdAt: number;
}

export type StructureUpdate = Partial<Pick<IdeaStructure, "headline" | "understanding" | "problem" | "solution" | "users">>;
export const STRUCTURE_FIELDS = ["headline", "understanding", "problem", "solution", "users"] as const;

/**
 * Who the SME is for this idea: the person with lived, first-hand experience
 * of the world it enters (her personality stays the same; this changes).
 */
export interface SmePerspective {
  /** e.g. "a hospital procurement head" */
  role: string;
  /** e.g. "25 years running procurement for a hospital group" */
  experience: string;
  /** Why this perspective would change the idea most right now. */
  why: string;
  /** Other lived realities worth hearing next (cross-domain ideas). */
  alternates: { role: string; lens: string }[];
}

export interface ConversationRecord {
  id: string;
  personaId: string;
  /** Who it was with, when that isn't a built-in persona (an investigator you created). */
  personaName?: string;
  startedAt: number;
  endedAt?: number;
  messages: ChatMessage[];
  result?: InvestigationResult;
  /** For the SME: who she was, this time. */
  sme?: SmePerspective;
  /** For the customer panel: who Mira, Asha and Rohan are, for this idea. */
  customers?: CustomerTrio;
  /** For the Investor Team: what's been tracked at the table. */
  notes?: TableNote[];
  /** For the Investor Team: the pitch, version by version (the Cofounders: the founder thesis's one-liner). */
  pitches?: PitchVersion[];
  /** For the Potential Cofounders: the founder unknowns they're keeping open. */
  unknowns?: FounderUnknown[];
  /** For the Potential Cofounders: the living founder thesis. */
  thesis?: FounderThesis;
}

/** Who one customer is for this idea (their archetype is fixed; the rest comes from the idea and the evidence). */
export interface CustomerIdentity {
  /** e.g. "a therapy client who has tried three wellbeing apps" / "Head of People at a 400-person software company". */
  role: string;
  /** One or two lines: their situation, and how they deal with the problem today. */
  situation: string;
  /** Mira: what she uses today. Asha: the kinds of tools she tries. Rohan: his organisation and buyer role (user, budget owner, approver…). */
  detail: string;
}

export type CustomerTrio = Record<"mira" | "asha" | "rohan", CustomerIdentity>;

export interface Experiment {
  id: string;
  hypothesis: string;
  experiment: string;
  expectedSignal: string;
  result?: string;
  updatedBelief?: string;
  status: "proposed" | "running" | "done";
  createdAt: number;
}

export type JourneyKind =
  | "idea"
  | "conversation"
  | "discovery"
  | "perspective"
  | "uncertainty"
  | "investigation"
  | "understanding"
  | "experiment"
  | "decision";

export interface JourneyEvent {
  id: string;
  kind: JourneyKind;
  title: string;
  detail?: string;
  personaId?: string;
  createdAt: number;
}

export type IdeaStatus =
  | "captured"
  | "investigating"
  | "experimenting"
  | "decided";

export interface Idea {
  id: string;
  mode: Mode;
  status: IdeaStatus;
  rawInput: string;
  structure: IdeaStructure;
  dimensions: Record<DimensionKey, DimensionStateRecord>;
  evidence: EvidenceItem[];
  assumptions: Assumption[];
  unknowns: Unknown[];
  risks: Risk[];
  conversations: ConversationRecord[];
  experiments: Experiment[];
  journey: JourneyEvent[];
  /** Persona ids the user has spoken with (for "different personas used"). */
  personasVisited: string[];
  nextAction?: string;
  /** Nex's latest nudge, cached for the situation (key) it was written for. */
  nexNote?: { key: string; text: string; emotion?: string };
  /** Documents shared about this idea (on the idea page or in any chat): 10 at most, read by everyone. */
  documents?: import("./docs").IdeaDocument[];
  /** What you kept: passages you highlighted and summaries you saved, newest last. */
  notes?: IdeaNote[];
  /** The Structured tab's model of the idea, and what it was built from (see lib/ideaModel.ts). */
  model?: { key: string; model: import("./ideaModel").IdeaModel; live: boolean; at: number; parts?: import("./ideaModel").Part[] };
  /** Texts from the people in your investigation, shown on the Observatory phone. */
  messages?: InvestigationMessage[];
  /** Engagements of the research team, oldest first (the last is the current one). */
  research?: ResearchSession[];
  /** The pitch, as it has evolved through business-case discussions (oldest first). */
  pitchHistory?: PitchVersion[];
  createdAt: number;
  updatedAt: number;
}

/**
 * Why a message was sent. Each trigger fires at most once per idea (per thread
 * for replies), when the journey reaches that point.
 */
export type MessageTrigger =
  | "buddies_arrival" // new idea: your friends read it and are coming over
  | "mentor_followup" // after the buddies' visit: the mentor offers to meet
  | "mentor_confirm" // you said yes: the mentor proposes a time
  | "research_update" // your research team found something worth knowing
  | "user_reply"; // your own quick reply

export type MessageSenderType = "you" | "friend" | "mentor" | "contact";

/** A text from someone in your investigation (not a system notification). */
export interface InvestigationMessage {
  id: string;
  ideaId: string;
  /** The conversation this belongs to: a persona id (e.g. "buddies", "mentor"). */
  threadId: string;
  senderId: string;
  senderName: string;
  senderType: MessageSenderType;
  content: string;
  timestamp: number;
  read: boolean;
  context: {
    trigger: MessageTrigger;
    tone?: string;
    purpose?: string;
    /** Written by the model (true) or the short built-in fallback (false). */
    live: boolean;
    /** Where tapping it takes you (e.g. straight to a research discovery). */
    link?: { href: string; label: string };
  };
}

export function makeEmptyDimensions(): Record<
  DimensionKey,
  DimensionStateRecord
> {
  const out = {} as Record<DimensionKey, DimensionStateRecord>;
  for (const d of DIMENSIONS) {
    out[d.key] = { state: "unknown", evidenceCount: 0 };
  }
  return out;
}

/** Something you kept: a highlighted passage, or a quick summary from a conversation. */
export interface IdeaNote {
  id: string;
  text: string;
  kind: "highlight" | "summary";
  /** Where it came from, e.g. "Naya · research" or "Remy · quick summary". */
  from: string;
  /** Where to find it again. */
  href?: string;
  createdAt: number;
}
