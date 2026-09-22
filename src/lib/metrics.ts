import type { Idea } from "./types";

/**
 * Investigation metrics. The north star is TIME TO MEANINGFUL NEXT ACTION —
 * how fast the product moves someone from "I have an idea" to "here's the next
 * thing I should actually test". We optimise for meaningful progress, not time
 * spent, so these are framed around evidence and decisions, not engagement.
 */

export interface IdeaMetrics {
  conversations: number;
  personasUsed: number;
  evidencePoints: number;
  sourceDiversity: number;
  contradictions: number;
  assumptionsSurfaced: number;
  openUnknowns: number;
  resolvedUnknowns: number;
  experiments: number;
  hasNextAction: boolean;
  /** ms from capture to first designed experiment / decided next action. */
  timeToNextActionMs?: number;
}

export function ideaMetrics(idea: Idea): IdeaMetrics {
  const sources = new Set(
    idea.evidence.filter((e) => e.source?.url).map((e) => e.source!.url),
  );
  const firstExperiment = idea.experiments[0]?.createdAt;
  const decidedAt = idea.nextAction
    ? idea.journey.find((j) => j.kind === "decision")?.createdAt
    : undefined;
  const milestone = [firstExperiment, decidedAt].filter(Boolean).sort()[0];

  return {
    conversations: idea.conversations.filter((c) => c.endedAt).length,
    personasUsed: new Set(idea.personasVisited).size,
    evidencePoints: idea.evidence.length,
    sourceDiversity: sources.size,
    contradictions: idea.evidence.filter((e) => e.polarity === "contradictory").length,
    assumptionsSurfaced: idea.assumptions.length,
    openUnknowns: idea.unknowns.filter((u) => !u.resolved).length,
    resolvedUnknowns: idea.unknowns.filter((u) => u.resolved).length,
    experiments: idea.experiments.length,
    hasNextAction: Boolean(idea.nextAction || idea.experiments.length),
    timeToNextActionMs: milestone ? milestone - idea.createdAt : undefined,
  };
}

export function formatDuration(ms?: number): string {
  if (!ms || ms < 0) return "—";
  const min = Math.round(ms / 60000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hr`;
  const d = Math.round(hr / 24);
  return `${d} day${d > 1 ? "s" : ""}`;
}
