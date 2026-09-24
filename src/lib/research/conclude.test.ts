import { beforeEach, describe, expect, it, vi } from "vitest";

const completeJSON = vi.fn();
vi.mock("../ai/claude", () => ({
  claude: () => null,
  claudeAvailable: () => true,
  claudeModel: () => "claude-haiku-4-5",
  researchModel: () => "claude-sonnet-5",
  searchModel: () => "claude-haiku-4-5",
  conversationModel: () => "claude-haiku-4-5",
  supportsEffort: () => true,
  thinkingParam: () => ({}),
  completeJSON: (...a: unknown[]) => completeJSON(...a),
}));

import { liveResearchConclude, type ConcludeInput } from "./live";
import type { ResearchContext } from "./types";

const context: ResearchContext = {
  idea: { mode: "venture", headline: "RFQ assistant", pitch: "", understanding: "Automating RFQs for small manufacturers", problem: "Quotes take days", solution: "Drafts RFQs", users: "Procurement leads", domain: "procurement" },
  whatIKnow: [],
  conversations: [],
  previousResearch: [],
  evidence: [],
  assumptions: [],
  hypotheses: [],
  contradictions: [],
  unknowns: [],
  recentChanges: [],
  history: [],
  userPriorities: [],
};
const input: ConcludeInput = {
  findings: [{ researcherId: "problem", statement: "Buyers say chasing quotes eats their week", kind: "pattern", provenance: "source", polarity: "supporting", sourceTier: "community", quote: "chasing quotes eats my week", source: "reddit.com" }],
  contradictions: [],
  openAssumptions: ["Buyers will trust automated picks", "Suppliers answer by email"],
  openUnknowns: ["Would they pay?", "How many RFQs a month?"],
};

describe("the research wrap-up", () => {
  beforeEach(() => completeJSON.mockReset());

  it("runs on the research model and maps its numbered picks back to the real statements", async () => {
    completeJSON.mockResolvedValueOnce({
      before: "b",
      after: "a",
      changes: ["c1", " "],
      structureUpdate: { headline: "", understanding: "Automating RFQs for small manufacturers", problem: "", solution: "", users: "Buyers at small manufacturers who chase quotes by email" },
      testedAssumptions: [{ index: 1, verdict: "Challenged", note: "They double-check picks." }, { index: 9, verdict: "holds", note: "made up" }],
      resolvedUnknowns: [2, 0, 7],
      newUnknowns: ["Would they pay per RFQ?"],
      newRisks: [{ statement: "Trust", severity: "extreme" }],
      dimensionUpdates: [{ dimension: "user_need", state: "some", note: "real pain" }, { dimension: "vibes", state: "strong", note: "" }],
    });
    const out = await liveResearchConclude(context, input);
    expect(completeJSON.mock.calls[0][0].model).toBe("claude-sonnet-5");
    expect(completeJSON.mock.calls[0][0].messages[0].content).toMatch(/1\. Buyers will trust automated picks/);
    expect(out?.changes).toEqual(["c1"]);
    // Unchanged fields aren't "updates".
    expect(out?.structureUpdate).toEqual({ users: "Buyers at small manufacturers who chase quotes by email" });
    expect(out?.testedAssumptions).toEqual([{ statement: "Buyers will trust automated picks", verdict: "challenged", note: "They double-check picks." }]);
    expect(out?.resolvedUnknowns).toEqual(["How many RFQs a month?"]);
    expect(out?.newRisks).toEqual([{ statement: "Trust", severity: "medium" }]);
    expect(out?.dimensionUpdates).toEqual([{ dimension: "user_need", state: "some", note: "real pain" }]);
    expect(out?.newEvidence).toEqual([]);
  });

  it("returns nothing when the model doesn't answer (the browser falls back)", async () => {
    completeJSON.mockResolvedValueOnce(null);
    expect(await liveResearchConclude(context, input)).toBeNull();
  });
});
