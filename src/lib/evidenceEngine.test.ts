import { describe, it, expect } from "vitest";
import { applyInvestigationResult, computeConfidence, biggestUncertainty } from "./evidenceEngine";
import { makeEmptyDimensions, type Idea, type InvestigationResult } from "./types";
import { structureIdea } from "./ideaCapture";

function baseIdea(): Idea {
  const ts = Date.now();
  return {
    id: "idea_test",
    mode: "venture",
    status: "captured",
    rawInput: "test",
    structure: structureIdea("An AI procurement assistant for small manufacturers"),
    dimensions: makeEmptyDimensions(),
    evidence: [],
    assumptions: [],
    unknowns: [{ id: "u1", question: "Would people pay?", resolved: false, createdAt: ts }],
    risks: [],
    conversations: [],
    experiments: [],
    journey: [],
    personasVisited: [],
    createdAt: ts,
    updatedAt: ts,
  };
}

function result(partial: Partial<InvestigationResult>): InvestigationResult {
  return {
    before: "",
    after: "",
    changes: [],
    newEvidence: [],
    newAssumptions: [],
    newUnknowns: [],
    resolvedUnknowns: [],
    newRisks: [],
    dimensionUpdates: [],
    sources: [],
    ...partial,
  };
}

describe("EvidenceEngine", () => {
  it("adds evidence and moves a dimension off 'unknown'", () => {
    const idea = baseIdea();
    const updated = applyInvestigationResult(idea, "end_user", result({
      newEvidence: [
        { id: "e1", statement: "Users feel the pain", provenance: "simulated", polarity: "supporting", dimension: "user_need", createdAt: Date.now() },
      ],
    }));
    expect(updated.evidence).toHaveLength(1);
    expect(updated.dimensions.user_need.state).not.toBe("unknown");
    expect(updated.dimensions.user_need.evidenceCount).toBe(1);
  });

  it("does not mutate the original idea (immutability)", () => {
    const idea = baseIdea();
    applyInvestigationResult(idea, "end_user", result({
      newAssumptions: ["assumption A"],
    }));
    expect(idea.assumptions).toHaveLength(0);
  });

  it("records contradictions and reflects them in confidence", () => {
    const idea = baseIdea();
    const updated = applyInvestigationResult(idea, "skeptic", result({
      newEvidence: [
        { id: "e2", statement: "A strong counter-case", provenance: "ai_inference", polarity: "contradictory", dimension: "differentiation", createdAt: Date.now() },
      ],
      dimensionUpdates: [{ dimension: "differentiation", state: "contradictory" }],
    }));
    expect(updated.dimensions.differentiation.state).toBe("contradictory");
    const conf = computeConfidence(updated);
    expect(conf.contradictory).toBe(1);
  });

  it("resolves an unknown when the result says so", () => {
    const idea = baseIdea();
    const updated = applyInvestigationResult(idea, "economic_buyer", result({
      resolvedUnknowns: ["Would people pay?"],
    }));
    expect(updated.unknowns[0].resolved).toBe(true);
  });

  it("confidence is 0 for a fresh idea and rises with evidence", () => {
    const idea = baseIdea();
    expect(computeConfidence(idea).score).toBe(0);
    const updated = applyInvestigationResult(idea, "tech_expert", result({
      dimensionUpdates: [{ dimension: "technical_feasibility", state: "strong" }],
    }));
    expect(computeConfidence(updated).score).toBeGreaterThan(0);
  });

  it("biggestUncertainty prefers contradictory then unknown dimensions", () => {
    const idea = baseIdea();
    idea.dimensions.competition.state = "contradictory";
    expect(biggestUncertainty(idea).dimension).toBe("competition");
  });
});

describe("what a wrap-up can change", () => {
  it("reframes the idea, marks the assumptions it tested, and re-judges a contradictory part", () => {
    const idea = baseIdea();
    idea.assumptions.push({ id: "a1", statement: "Buyers will trust automated supplier picks", tested: false, createdAt: 1 });
    idea.dimensions.user_need.state = "contradictory";
    const out = applyInvestigationResult(
      idea,
      "researcher",
      result({
        structureUpdate: { users: "Procurement leads at small manufacturers who chase quotes by email", headline: "  " },
        testedAssumptions: [{ statement: "Buyers will trust automated supplier picks", verdict: "challenged", note: "Several threads say they double-check every pick." }],
        dimensionUpdates: [{ dimension: "user_need", state: "some", note: "Real pain, mixed on trust" }],
      }),
    );
    expect(out.structure.users).toBe("Procurement leads at small manufacturers who chase quotes by email");
    expect(out.structure.headline).toBe(idea.structure.headline); // blank = unchanged
    expect(out.assumptions[0]).toMatchObject({ tested: true, verdict: "challenged", note: "Several threads say they double-check every pick." });
    expect(out.dimensions.user_need.state).toBe("some");
    // The original is untouched.
    expect(idea.assumptions[0].tested).toBe(false);
  });
});
