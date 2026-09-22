import { describe, it, expect } from "vitest";
import { runFallback } from "./fallback";
import type { ConverseRequest, IdeaSnapshot } from "./contract";

const snapshot: IdeaSnapshot = {
  mode: "venture",
  pitch: "An AI procurement assistant for small manufacturers",
  headline: "AI procurement assistant for small manufacturers",
  understanding: "An assistant that handles supplier back-and-forth.",
  problem: "Small manufacturers waste days chasing suppliers.",
  solution: "An AI that drafts and compares quotes.",
  users: "Small manufacturers with tiny procurement teams.",
  domain: "procurement",
  openUnknowns: ["Would procurement managers pay?"],
  openAssumptions: ["Procurement teams feel this problem."],
};

function req(action: ConverseRequest["action"], personaId: string): ConverseRequest {
  return {
    action,
    personaId,
    idea: snapshot,
    messages: [
      { id: "m1", role: "persona", content: "opener", createdAt: 1 },
      { id: "m2", role: "user", content: "Nobody has solved this before, we'd be first.", createdAt: 2 },
    ],
  };
}

describe("fallback conversation engine (honesty)", () => {
  it("opens with at least one persona message", () => {
    const res = runFallback(req("open", "best_friend"));
    expect(res.messages && res.messages.length).toBeGreaterThan(0);
    expect(res.live).toBe(false);
  });

  it("research personas warn that live research is unavailable", () => {
    const res = runFallback(req("open", "researcher"));
    expect(res.notices?.join(" ")).toMatch(/research/i);
  });

  it("never fabricates a cited 'fact' or 'source' in fallback conclusions", () => {
    for (const persona of ["researcher", "competitor", "skeptic", "domain_expert", "business_expert"]) {
      const res = runFallback(req("conclude", persona));
      const ev = res.result?.newEvidence ?? [];
      for (const e of ev) {
        // No fabricated external evidence: fact/source require a real citation, which fallback never has.
        expect(["fact", "source"]).not.toContain(e.provenance);
        if (e.provenance === "source" || e.provenance === "fact") {
          expect(e.source?.url).toBeTruthy();
        }
      }
    }
  });

  it("simulated personas label evidence as simulated, not fact", () => {
    const res = runFallback(req("conclude", "end_user"));
    const ev = res.result?.newEvidence ?? [];
    expect(ev.every((e) => e.provenance !== "fact")).toBe(true);
  });

  it("skeptic produces a contradiction and names what would change its mind", () => {
    const res = runFallback(req("conclude", "skeptic"));
    const dims = res.result?.dimensionUpdates ?? [];
    expect(dims.some((d) => d.state === "contradictory")).toBe(true);
    expect((res.result?.newUnknowns ?? []).join(" ")).toMatch(/wrong|change/i);
  });

  it("produces a before and after for the Before/After reveal", () => {
    const res = runFallback(req("conclude", "mentor"));
    expect(res.result?.before).toBeTruthy();
    expect(res.result?.after).toBeTruthy();
  });
});
