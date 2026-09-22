import { biggestUncertainty } from "./evidenceEngine";
import { PERSONAS, personasForMode, type PersonaDefinition } from "./personas";
import type { DimensionKey, Idea } from "./types";

/**
 * Recommend who to talk to next. The system *suggests* based on the biggest
 * current uncertainty but never forces a path — it always returns alternates,
 * and the UI lets the user choose anyone.
 */

const DIMENSION_TO_PERSONA: Record<DimensionKey, string> = {
  problem_severity: "end_user",
  user_need: "end_user",
  willingness_to_pay: "economic_buyer",
  competition: "competitor",
  differentiation: "competitor",
  technical_feasibility: "tech_expert",
  economics: "business_expert",
  market_opportunity: "researcher",
  regulatory_risk: "domain_expert",
  evidence_quality: "experiment_designer",
};

export interface Recommendation {
  primary: PersonaDefinition;
  reason: string;
  alternates: PersonaDefinition[];
  uncertaintyLabel: string;
}

export function recommendNext(idea: Idea): Recommendation {
  const available = personasForMode(idea.mode);
  const { dimension, label } = biggestUncertainty(idea);

  const visited = new Set(idea.personasVisited);
  const wantedId = DIMENSION_TO_PERSONA[dimension];

  // Prefer the dimension-matched persona if available & (ideally) unvisited.
  const pool = available.length ? available : PERSONAS;
  const byId = (id: string) => pool.find((p) => p.id === id);

  let primary =
    byId(wantedId) ??
    pool.find((p) => p.focusDimensions.includes(dimension)) ??
    pool[0];

  // If already visited and there's an unvisited good option, nudge onward.
  if (visited.has(primary.id)) {
    const fresh = pool.find(
      (p) => !visited.has(p.id) && p.focusDimensions.includes(dimension),
    );
    if (fresh) primary = fresh;
  }

  const reason = reasonFor(idea, dimension, label);

  const alternates = pool
    .filter((p) => p.id !== primary.id)
    .sort((a, b) => {
      // Unvisited first, then those touching the uncertainty.
      const av = visited.has(a.id) ? 1 : 0;
      const bv = visited.has(b.id) ? 1 : 0;
      if (av !== bv) return av - bv;
      const ad = a.focusDimensions.includes(dimension) ? 0 : 1;
      const bd = b.focusDimensions.includes(dimension) ? 0 : 1;
      return ad - bd;
    })
    .slice(0, 3);

  return { primary, reason, alternates, uncertaintyLabel: label };
}

function reasonFor(idea: Idea, dimension: DimensionKey, label: string): string {
  const d = idea.dimensions[dimension];
  const conversations = idea.conversations.length;
  if (conversations === 0) {
    return `You've just captured the idea. A good first conversation will surface what you're assuming without realising.`;
  }
  switch (d.state) {
    case "contradictory":
      return `The evidence on ${label.toLowerCase()} is pulling in two directions — worth resolving before you go further.`;
    case "unknown":
      return `We know almost nothing yet about ${label.toLowerCase()} — it's the biggest hole in the picture.`;
    case "weak":
      return `${label} is only lightly evidenced so far. A focused conversation could firm it up or break it.`;
    default:
      return `${label} is the least settled part of the picture right now.`;
  }
}
