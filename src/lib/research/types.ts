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
