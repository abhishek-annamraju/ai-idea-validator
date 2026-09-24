import { describe, expect, it } from "vitest";
import { ideaKnowledge, ideaToSnapshot } from "./contract";
import { makeEmptyDimensions, type Idea } from "../types";
import { createSession } from "../research/director";

function idea(): Idea {
  const base: Idea = {
    id: "i1",
    mode: "venture",
    status: "investigating",
    rawInput: "RFQ assistant",
    structure: { headline: "RFQ assistant", understanding: "u", problem: "p", solution: "s", users: "buyers", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "procurement" },
    dimensions: makeEmptyDimensions(),
    evidence: [],
    assumptions: [{ id: "a1", statement: "Buyers trust automated picks", tested: true, verdict: "challenged", note: "They double-check", createdAt: 1 }],
    unknowns: [],
    risks: [{ id: "r1", statement: "ERP integration", severity: "high", createdAt: 1 }],
    conversations: [],
    experiments: [],
    journey: [],
    personasVisited: [],
    createdAt: 1,
    updatedAt: 1,
  };
  const s = createSession(base);
  s.webResearch = true;
  s.sources = [{ id: "src1", title: "Thread", url: "https://www.reddit.com/r/procurement/x", missionId: "m", quotes: ["80% chasing people"] }];
  s.findings = [
    { id: "f1", missionId: "m", researcherId: "problem", statement: "Small-team buyers say the job is mostly chasing people", kind: "pattern", provenance: "source", polarity: "supporting", sourceIds: ["src1"], confidence: "medium", relatedFindingIds: [], createdAt: 1, quote: "80% chasing people", sourceTier: "community" },
  ];
  s.synthesis = { topFindingIds: ["f1"], whatChanged: ["Naya: chasing people"], contradictsIdea: [], stillUnknown: ["Would they pay?"], nextBest: { label: "x", reason: "y" }, updatedAt: 1 };
  base.dimensions.user_need.state = "some";
  return { ...base, research: [s] };
}

describe("what the next conversation is told", () => {
  it("carries the research report with sources, tested assumptions and risks", () => {
    const k = ideaKnowledge(idea());
    expect(k).toMatch(/THE RESEARCH TEAM'S REPORT \(with live web research\)/);
    expect(k).toMatch(/Small-team buyers say the job is mostly chasing people — "80% chasing people" \(reddit\.com\)/);
    expect(k).toMatch(/community source/);
    expect(k).toMatch(/Buyers trust automated picks → challenged \(They double-check\)/);
    expect(k).toMatch(/\(high\) ERP integration/);
    expect(k).toMatch(/User need/i);
    expect(k.length).toBeLessThanOrEqual(6000);
  });

  it("is only sent in the conversation you start", () => {
    expect(ideaToSnapshot(idea()).knowledge).toBeUndefined();
    const snap = ideaToSnapshot(idea(), { withKnowledge: true });
    expect(snap.knowledge).toMatch(/RESEARCH TEAM'S REPORT/);
    expect(snap.hasResearch).toBe(true);
  });
});
