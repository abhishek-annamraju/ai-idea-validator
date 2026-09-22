import { biggestUncertainty } from "./evidenceEngine";
import { PERSONAS, canonicalPersonaId, personasForMode, type PersonaDefinition } from "./personas";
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

  const visited = new Set(idea.personasVisited.map(canonicalPersonaId));
  const wantedId = DIMENSION_TO_PERSONA[dimension];

  // Prefer the dimension-matched persona if available & (ideally) unvisited.
  const pool = available.length ? available : PERSONAS;
  const byId = (id: string) => pool.find((p) => p.id === id);

  // First conversation always starts warm: hang out with your close buddies.
  const noConversationsYet = idea.conversations.filter((c) => c.endedAt).length === 0;
  const friend = byId("buddies");
  let primary =
    (noConversationsYet && friend) ||
    byId(wantedId) ||
    pool.find((p) => p.focusDimensions.includes(dimension)) ||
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
  const conversations = idea.conversations.filter((c) => c.endedAt).length;
  if (conversations === 0) {
    return `Fresh idea, no baggage yet. Start with someone who's on your side — Kai and Maya will happily poke at the obvious stuff you're too close to notice. 🙂`;
  }
  switch (d.state) {
    case "contradictory":
      return `The evidence on ${label.toLowerCase()} is pulling in two directions. 😬 Worth untangling before you build anything on top of it.`;
    case "unknown":
      return `We know basically nothing about ${label.toLowerCase()} yet — it's the biggest hole in the picture right now.`;
    case "weak":
      return `${label} is running on vibes so far. 🤏 One focused chat could firm it up… or cheerfully break it.`;
    default:
      return `${label} is the wobbliest part of the picture at the moment.`;
  }
}
