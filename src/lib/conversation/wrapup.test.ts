import { describe, expect, it, vi } from "vitest";

const completeJSON = vi.fn();
vi.mock("../ai/claude", () => ({
  completeJSON: (o: unknown) => completeJSON(o),
  completeText: vi.fn(),
  conversationModel: () => "conv-model",
  claudeAvailable: () => true,
}));

import { runLive, withBudget } from "./live";

const idea = {
  mode: "venture" as const,
  pitch: "An RFP drafting assistant",
  headline: "RFP helper",
  understanding: "",
  problem: "RFPs take ages",
  solution: "Drafts them",
  users: "Procurement teams",
  domain: "procurement",
  openUnknowns: [],
  openAssumptions: [],
};
const messages = [
  { id: "u1", role: "user" as const, content: "We'd build it on top of Word first.", createdAt: 0 },
  { id: "p1", role: "persona" as const, speaker: "arin", content: "Buy the parsing, build the drafting.", createdAt: 0 },
];
const conclusion = { before: "b", after: "a", changes: ["c"], newAssumptions: [], newUnknowns: [], resolvedUnknowns: [], newRisks: [], newEvidence: [], dimensionUpdates: [] };

describe("wrapping up never leaves you waiting", () => {
  it("withBudget: the value when it's in time, null when it isn't", async () => {
    expect(await withBudget(Promise.resolve(3), 50)).toBe(3);
    expect(await withBudget(new Promise((r) => setTimeout(() => r(3), 200)), 20)).toBeNull();
    expect(await withBudget(Promise.reject(new Error("x")), 50)).toBeNull();
  });

  it("the cofounders' wrap-up is two smaller calls at once, merged", async () => {
    completeJSON.mockReset().mockImplementation(async (o: { messages: { content: string }[] }) =>
      /Fill in only founderSnapshot/.test(o.messages[0].content) ? { founderSnapshot: { building: "A drafting helper", thesis: "t" } } : conclusion,
    );
    const res = await runLive({ action: "conclude", personaId: "cofounder", idea, messages, table: { notes: [], pitch: "" } });
    expect(completeJSON).toHaveBeenCalledTimes(2);
    expect(res.live).toBe(true);
    expect(res.result?.founderSnapshot?.building).toBe("A drafting helper");
  });

  it("falls back to the offline wrap-up when the model fails", async () => {
    completeJSON.mockReset().mockResolvedValue(null);
    const res = await runLive({ action: "conclude", personaId: "cofounder", idea, messages, table: { notes: [], pitch: "" } });
    expect(res.live).toBe(false);
    expect(res.result).toBeTruthy();
  });
});
