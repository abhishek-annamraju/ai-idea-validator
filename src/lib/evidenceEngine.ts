import {
  DIMENSIONS,
  EVIDENCE_STATE_META,
  STRUCTURE_FIELDS,
  type DimensionKey,
  type EvidenceItem,
  type EvidenceState,
  type Idea,
  type InvestigationResult,
} from "./types";
import { uid, now } from "./id";

/**
 * EvidenceEngine: the single place that mutates an idea's knowledge in response
 * to an investigation. It keeps provenance intact, updates dimension states, and
 * derives an *Evidence Confidence* metric that is explicitly NOT a probability
 * of success — it measures how well-evidenced our current beliefs are.
 */

const STATE_ORDER: EvidenceState[] = [
  "unknown",
  "weak",
  "some",
  "strong",
];

/** Merge a new state into an existing one, letting contradiction dominate. */
function combineState(
  prev: EvidenceState,
  next: EvidenceState,
): EvidenceState {
  if (next === "contradictory" || prev === "contradictory") {
    // A contradiction stands until explicitly resolved by stronger support.
    if (next === "strong") return "some";
    return "contradictory";
  }
  const pi = STATE_ORDER.indexOf(prev);
  const ni = STATE_ORDER.indexOf(next);
  return STATE_ORDER[Math.max(pi, ni)];
}

export function applyInvestigationResult(
  idea: Idea,
  personaId: string,
  result: InvestigationResult,
): Idea {
  const ts = now();
  const draft: Idea = structuredCloneSafe(idea);

  // Evidence
  for (const ev of result.newEvidence) {
    const item: EvidenceItem = {
      ...ev,
      id: ev.id || uid("ev"),
      personaId: ev.personaId || personaId,
      createdAt: ev.createdAt || ts,
    };
    draft.evidence.push(item);
    if (item.dimension) {
      const d = draft.dimensions[item.dimension];
      d.evidenceCount += 1;
      const incoming: EvidenceState =
        item.polarity === "contradictory"
          ? "contradictory"
          : item.polarity === "supporting"
            ? d.evidenceCount >= 3
              ? "strong"
              : "some"
            : "weak";
      d.state = combineState(d.state, incoming);
      d.updatedAt = ts;
    }
  }

  // Explicit dimension updates (persona judgement) win where provided.
  for (const du of result.dimensionUpdates) {
    const d = draft.dimensions[du.dimension];
    d.state = du.state;
    d.note = du.note;
    d.updatedAt = ts;
  }

  // Assumptions
  for (const a of result.newAssumptions) {
    if (draft.assumptions.some((x) => similar(x.statement, a))) continue;
    draft.assumptions.push({
      id: uid("as"),
      statement: a,
      tested: false,
      createdAt: ts,
      personaId,
    });
  }

  // Unknowns (add new, resolve matched)
  for (const q of result.newUnknowns) {
    if (draft.unknowns.some((x) => similar(x.question, q))) continue;
    draft.unknowns.push({
      id: uid("un"),
      question: q,
      resolved: false,
      createdAt: ts,
      personaId,
    });
  }
  for (const q of result.resolvedUnknowns) {
    const match = draft.unknowns.find((x) => similar(x.question, q));
    if (match) match.resolved = true;
  }

  // Assumptions the evidence tested.
  for (const t of result.testedAssumptions ?? []) {
    const match = draft.assumptions.find((x) => similar(x.statement, t.statement));
    if (match) {
      match.tested = true;
      match.verdict = t.verdict;
      match.note = t.note || undefined;
    }
  }

  // The idea's own framing, where the evidence changes how it should read.
  for (const k of STRUCTURE_FIELDS) {
    const v = result.structureUpdate?.[k]?.trim();
    if (v && v !== draft.structure[k]) draft.structure[k] = v;
  }

  // Risks
  for (const r of result.newRisks) {
    if (draft.risks.some((x) => similar(x.statement, r.statement))) continue;
    draft.risks.push({
      id: uid("rk"),
      statement: r.statement,
      severity: r.severity,
      createdAt: ts,
      personaId,
    });
  }

  // Evidence quality dimension reflects source diversity.
  const sources = new Set(
    draft.evidence.filter((e) => e.source?.url).map((e) => e.source!.url),
  );
  const eq = draft.dimensions.evidence_quality;
  eq.evidenceCount = draft.evidence.length;
  if (sources.size >= 3) eq.state = "strong";
  else if (sources.size >= 1) eq.state = combineState(eq.state, "some");
  else if (draft.evidence.length > 0 && eq.state === "unknown") eq.state = "weak";

  if (!draft.personasVisited.includes(personaId)) {
    draft.personasVisited.push(personaId);
  }
  draft.updatedAt = ts;
  return draft;
}

function similar(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  return norm(a) === norm(b);
}

function structuredCloneSafe<T>(v: T): T {
  if (typeof structuredClone === "function") return structuredClone(v);
  return JSON.parse(JSON.stringify(v));
}

export interface ConfidenceSummary {
  /** 0–100. Explicitly "evidence confidence", not probability of success. */
  score: number;
  evidencePoints: number;
  dimensionsTouched: number;
  supporting: number;
  contradictory: number;
  unknownCount: number;
}

const STATE_WEIGHT: Record<EvidenceState, number> = {
  strong: 1,
  some: 0.6,
  weak: 0.3,
  contradictory: 0.15,
  unknown: 0,
};

/**
 * Evidence Confidence = how well-evidenced our beliefs are across dimensions,
 * dampened by how many dimensions remain unknown. NOT a success probability.
 */
export function computeConfidence(idea: Idea): ConfidenceSummary {
  const dims = DIMENSIONS.map((d) => idea.dimensions[d.key]);
  const touched = dims.filter((d) => d.state !== "unknown");
  const raw =
    dims.reduce((sum, d) => sum + STATE_WEIGHT[d.state], 0) / dims.length;
  // Coverage factor: unknown dimensions cap how confident we can claim to be.
  const coverage = touched.length / dims.length;
  const score = Math.round(raw * (0.55 + 0.45 * coverage) * 100);

  const supporting = idea.evidence.filter(
    (e) => e.polarity === "supporting",
  ).length;
  const contradictory = idea.evidence.filter(
    (e) => e.polarity === "contradictory",
  ).length;

  return {
    score,
    evidencePoints: idea.evidence.length,
    dimensionsTouched: touched.length,
    supporting,
    contradictory,
    unknownCount: idea.unknowns.filter((u) => !u.resolved).length,
  };
}

/** The current single biggest uncertainty, used to recommend a next step. */
export function biggestUncertainty(idea: Idea): {
  dimension: DimensionKey;
  label: string;
} {
  // Prefer contradictory, then unknown, then weakest evidenced.
  const scored = DIMENSIONS.map((d) => {
    const s = idea.dimensions[d.key].state;
    const priority =
      s === "contradictory" ? 4 : s === "unknown" ? 3 : s === "weak" ? 2 : s === "some" ? 1 : 0;
    return { key: d.key, label: d.label, priority };
  }).sort((a, b) => b.priority - a.priority);
  return { dimension: scored[0].key, label: scored[0].label };
}

export function stateGlyph(state: EvidenceState): string {
  return EVIDENCE_STATE_META[state].glyph;
}
