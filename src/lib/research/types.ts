import type { DimensionKey, EvidencePolarity, Mode, Provenance } from "../types";
import type { ResearcherId, SignalKey } from "./team";

/**
 * The research investigation's data model. A ResearchSession is one
 * engagement of the team: the meeting, the plan, the missions they work
 * through in the background, and everything they find. It's stored on the idea
 * and everything the UI shows is derived from it, so progress survives
 * navigation and reloads, and the UI updates live as events arrive.
 */

/** Everything the team knows before they start (never a blank page). */
export interface ResearchContext {
  idea: {
    mode: Mode;
    headline: string;
    pitch: string;
    understanding: string;
    problem: string;
    solution: string;
    users: string;
    domain: string;
  };
  /** Digests of the documents the founder shared (kept current as documents are added). */
  documents?: string;
  /** The Observatory / What I know so far: each part and how solid it is. */
  whatIKnow: { dimension: DimensionKey; label: string; state: string; note?: string }[];
  /** Earlier conversations and what they changed. */
  conversations: { with: string; after: string; changes: string[] }[];
  /** What earlier research sessions established (statements, by whom). */
  previousResearch: { statement: string; researcher: ResearcherId; provenance: Provenance }[];
  evidence: { statement: string; provenance: Provenance; polarity: EvidencePolarity; dimension?: DimensionKey }[];
  assumptions: string[];
  /** Hypotheses under test (from experiments). */
  hypotheses: string[];
  contradictions: string[];
  unknowns: string[];
  recentChanges: string[];
  history: string[];
  /** What you asked the team to look at, in your words. */
  userPriorities: string[];
}

export type MissionStatus = "pending" | "running" | "done" | "skipped";

export interface ResearchMission {
  id: string;
  /** 0 = the joint signal scan; 1+ = individual domains. */
  step: number;
  /** Who works it (all three for step 0). */
  researcherIds: ResearcherId[];
  title: string;
  /** The question it answers. */
  question: string;
  /** Why it's on the plan (e.g. "you asked", "untested assumption"). */
  why: string;
  origin: "plan" | "user" | "rabbit_hole" | "follow_up";
  /** A mission that does something other than search: Naya pulling the people-and-problem picture together. */
  task?: "problem_brief";
  dimension?: DimensionKey;
  status: MissionStatus;
  /** Relative size, for meaningful progress. */
  weight: number;
  startedAt?: number;
  doneAt?: number;
  /** Search queries a worker ran (for the research trail). */
  queries?: string[];
  /** Why the web search didn't give this mission anything to cite (timed out, rejected…), in words. */
  searchIssue?: string;
  /** Why it was skipped (e.g. duplicate of earlier research). */
  skippedBecause?: string;
}

export interface ResearchSource {
  id: string;
  title: string;
  url?: string;
  /** Which mission surfaced it. */
  missionId: string;
  /** What the source was cited for (verbatim excerpts). */
  quotes?: string[];
}

export type FindingKind =
  | "signal" // the idea showing up in the world (or not)
  | "pattern" // a recurring behaviour / complaint
  | "competitor"
  | "substitute"
  | "money" // spending, pricing, willingness to pay
  | "dependency"
  | "risk"
  | "gap" // an opening nobody covers
  | "lead" // where to look next / what would settle it
  | "unknown";

export interface ResearchFinding {
  id: string;
  missionId: string;
  researcherId: ResearcherId;
  statement: string;
  detail?: string;
  kind: FindingKind;
  /** "fact"/"source" only ever with at least one source. */
  provenance: Provenance;
  polarity: EvidencePolarity;
  dimension?: DimensionKey;
  sourceIds: string[];
  confidence: "low" | "medium" | "high";
  surprising?: boolean;
  /** The assumption this challenges, in the idea's words. */
  challenges?: string;
  /** The Step 0 question this helps answer. */
  signal?: SignalKey;
  relatedFindingIds: string[];
  /** Matches one of your research priorities. */
  answersPriority?: string;
  /** The verbatim excerpt from a cited source that backs it (sourced findings only). */
  quote?: string;
  /** What kind of source backs it (research playbook tiers): official/primary, industry publication, people talking, or low-confidence. */
  sourceTier?: SourceTier;
  /** What kind of evidence this is (Naya labels every people-and-problem finding). */
  evidenceType?: EvidenceType;
  /** The segment, role or place it's about, as the source describes it. */
  segment?: string;
  createdAt: number;
}

/**
 * Naya keeps these apart: something the sources establish about who people are
 * or what they do, the user's own words, the team's inference, an untested
 * assumption, or an open question.
 */
export const EVIDENCE_TYPES = [
  "demographic_fact",
  "behavioural_pattern",
  "user_statement",
  "research_evidence",
  "ai_inference",
  "assumption",
  "unknown",
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

/** The kinds that need a source behind them. */
export const SOURCED_EVIDENCE_TYPES: EvidenceType[] = ["demographic_fact", "behavioural_pattern", "research_evidence"];

export const EVIDENCE_TYPE_LABEL: Record<EvidenceType, string> = {
  demographic_fact: "Demographic fact",
  behavioural_pattern: "Behaviour pattern",
  user_statement: "Your words",
  research_evidence: "Research evidence",
  ai_inference: "Team's inference",
  assumption: "Assumption",
  unknown: "Unknown",
};

/** How well the evidence backs a point, in words (never a score). */
export type BriefStrength = "strong" | "some" | "weak" | "unknown";

export interface BriefPoint {
  text: string;
  findingIds: string[];
  strength: BriefStrength;
}

/** One segment in Naya's comparison: every cell is words from the evidence, or "unknown". */
export interface SegmentRow {
  segment: string;
  frequency: string;
  severity: string;
  workaround: string;
  spend: string;
  trigger: string;
  barriers: string;
  urgency: string;
  evidence: BriefStrength;
  findingIds: string[];
}

export const BRIEF_QUESTIONS = [
  { key: "who", label: "Who has the problem?" },
  { key: "what", label: "What exactly is the problem?" },
  { key: "howOften", label: "How often does it happen?" },
  { key: "severity", label: "How severe is it?" },
  { key: "today", label: "How do people solve it today?" },
  { key: "whyNot", label: "Why haven't they solved it already?" },
  { key: "whenUrgent", label: "When does it become urgent?" },
  { key: "whichSegments", label: "Which segments care most?" },
] as const;
export type BriefQuestionKey = (typeof BRIEF_QUESTIONS)[number]["key"];

/** Naya's read on the people and the problem: what the evidence says, never a verdict. */
export interface ProblemBrief {
  answers: Record<BriefQuestionKey, BriefPoint>;
  /** "The strongest evidence currently points toward X because…" (never "this is your target customer"). */
  leaning?: BriefPoint;
  segments: SegmentRow[];
  strongest: string[];
  weakest: string[];
  differences: string[];
  supports: string[];
  contradicts: string[];
  unknowns: string[];
  live: boolean;
  createdAt: number;
}

export type SourceTier = "primary" | "secondary" | "community" | "low";

export interface ResearchContradiction {
  id: string;
  findingIds: [string, string];
  summary: string;
  createdAt: number;
}

export interface ResearchRabbitHole {
  id: string;
  researcherId: ResearcherId;
  title: string;
  /** What they stumbled on. */
  why: string;
  /** What investigating it would answer. */
  question: string;
  status: "open" | "investigating" | "later" | "done";
  /** The Director thinks it's worth it. */
  recommended: boolean;
  createdAt: number;
}

/** A moment of the team talking among themselves, surfaced only when it produced an insight. */
export interface TeamMoment {
  id: string;
  lines: { researcherId: ResearcherId; text: string; emotion?: string }[];
  findingIds: string[];
  createdAt: number;
}

export interface TeamLine {
  id: string;
  speaker: ResearcherId | "user";
  text: string;
  /** Her face while she says it. */
  emotion?: string;
  /** Documents you shared with this line. */
  attachments?: import("../docs").Attachment[];
  createdAt: number;
}

export type ResearchEventType =
  | "RESEARCH_STARTED"
  | "RESEARCH_MISSION_STARTED"
  | "RESEARCH_SOURCE_FOUND"
  | "RESEARCH_PATTERN_FOUND"
  | "RESEARCH_FINDING_CREATED"
  | "RESEARCH_CONTRADICTION_FOUND"
  | "RESEARCH_RABBIT_HOLE_FOUND"
  | "RESEARCH_PROGRESS"
  | "RESEARCH_SYNTHESIS_UPDATED"
  | "OBSERVATORY_UPDATED"
  | "TOP_FINDINGS_READY"
  | "SIGNAL_SCAN_READY"
  | "RESEARCH_COMPLETED";

export interface ResearchEvent {
  id: string;
  type: ResearchEventType;
  at: number;
  text: string;
  researcherId?: ResearcherId;
  missionId?: string;
  findingId?: string;
  /** Worth a notification (only material changes are). */
  notify?: boolean;
}

export interface ResearchSynthesis {
  topFindingIds: string[];
  whatChanged: string[];
  contradictsIdea: string[];
  stillUnknown: string[];
  biggestUnknown?: string;
  nextBest: { label: string; personaId?: string; reason: string };
  updatedAt: number;
}

export interface ResearchProgress {
  /** 0–100, from completed mission weight (real progress, not a timer). */
  pct: number;
  /** The last meaningful milestone, in words. */
  milestone: string;
  missionsDone: number;
  missionsTotal: number;
  /** Step 0 questions with at least one finding. */
  signalsCovered: SignalKey[];
}

export type SessionStatus = "meeting" | "researching" | "complete";

export interface ResearchSession {
  id: string;
  ideaId: string;
  status: SessionStatus;
  createdAt: number;
  updatedAt: number;
  context: ResearchContext;
  /** The meeting, then any conversation with the team. */
  meeting: TeamLine[];
  /** Talking to the team during / after research. */
  chat: TeamLine[];
  missions: ResearchMission[];
  findings: ResearchFinding[];
  sources: ResearchSource[];
  contradictions: ResearchContradiction[];
  rabbitHoles: ResearchRabbitHole[];
  moments: TeamMoment[];
  events: ResearchEvent[];
  /** Leads the Director dropped as duplicates (kept for the full investigation). */
  discarded: { statement: string; reason: string; researcherId: ResearcherId }[];
  synthesis?: ResearchSynthesis;
  /** Naya's people-and-problem brief, once she's pulled it together. */
  problemBrief?: ProblemBrief;
  /** Findings already pushed into the Observatory. */
  appliedFindingIds: string[];
  /** Whether findings came from a live web search (vs. reasoning only). */
  webResearch: boolean;
  /** Top 6 have been announced. */
  topAnnounced: boolean;
  /** No new missions start until you resume. */
  paused?: boolean;
  /** Why: you asked for a pause, or they finished the signal scan and are waiting for your go-ahead. */
  pauseReason?: "user" | "signal_scan";
  /** You said goodbye and saw what changed (and whether you updated the idea). */
  concluded?: { at: number; applied: boolean };
}
