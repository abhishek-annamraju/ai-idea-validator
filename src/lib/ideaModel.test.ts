import { describe, it, expect } from "vitest";
import { z } from "zod/v4";
import { confidenceOf, deriveModel, investigateHref, mapRefs, modelInput, modelKey, ModelOutputSchema, normalizeModel, personaFor, NEXT_PERSONAS } from "./ideaModel";
import { makeEmptyDimensions, type EvidenceItem, type Idea } from "./types";
import type { ResearchSession } from "./research/types";

function idea(extra: Partial<Idea> = {}): Idea {
  return {
    id: "i", mode: "venture", status: "investigating", rawInput: "x",
    structure: { headline: "Bedtime help for parents", understanding: "", problem: "Bedtime battles wear parents out", solution: "Expert-reviewed guidance by chat", users: "Parents of toddlers", context: "", motivation: "", potentialValue: "Calmer evenings", potentialMetrics: [], domain: "parenting" },
    dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
    conversations: [], experiments: [], journey: [], personasVisited: [], createdAt: 1, updatedAt: 1,
    ...extra,
  };
}

const ev = (id: string, over: Partial<EvidenceItem> = {}): EvidenceItem => ({ id, statement: `Statement ${id}`, provenance: "ai_inference", polarity: "supporting", createdAt: 1, ...over });

describe("confidence is counted, never claimed", () => {
  const evidence = [
    ev("a", { provenance: "source", source: { title: "Study" }, personaId: "researcher" }),
    ev("b", { provenance: "customer_perspective", personaId: "end_user" }),
    ev("c", { provenance: "user_statement" }),
    ev("x", { polarity: "contradictory" }),
  ];
  it("high: two supporting items with a source or two voices", () => {
    expect(confidenceOf(["a", "b"], evidence).level).toBe("high");
  });
  it("medium: one supporting item", () => {
    expect(confidenceOf(["c"], evidence).level).toBe("medium");
  });
  it("low: none, unknown ids, or contradicted", () => {
    expect(confidenceOf([], evidence).level).toBe("low");
    expect(confidenceOf(["nope"], evidence).level).toBe("low");
    expect(confidenceOf(["a", "b", "x"], evidence).level).toBe("low");
  });
});

describe("deriveModel (offline)", () => {
  it("a bare idea still reads at a glance, and the solution is a hypothesis", () => {
    const m = deriveModel(idea({ unknowns: [{ id: "u", question: "Would parents pay for this?", resolved: false, createdAt: 1 }], assumptions: [{ id: "a", statement: "Parents want expert advice.", tested: false, createdAt: 1 }] }));
    expect(m.glance).toMatchObject({ idea: "Bedtime help for parents", forWhom: "Parents of toddlers", solution: "Expert-reviewed guidance by chat" });
    expect(m.solution.proposed.kind).toBe("hypothesis");
    expect(m.problem.core.kind).toBe("hypothesis");
    expect(m.gaps.assumptions[0].kind).toBe("assumption");
    expect(m.next.length).toBeGreaterThanOrEqual(2);
    expect(m.next[0].persona).toBe("investors");
    expect(m.gaps.unknowns.length).toBeGreaterThan(0);
  });

  it("a rich idea fills people, alternatives, frequency, severity and evidence-backed pains", () => {
    const brief = {
      answers: {
        who: { text: "Parents of 2–4 year olds", findingIds: [], strength: "some" },
        what: { text: "Bedtime takes over an hour, most nights", findingIds: [], strength: "some" },
        howOften: { text: "Daily for many families", findingIds: [], strength: "some" },
        severity: { text: "High: exhausting and stressful", findingIds: [], strength: "some" },
        today: { text: "Forums and advice from friends", findingIds: [], strength: "some" },
        whyNot: { text: "Advice is generic and conflicting", findingIds: [], strength: "some" },
        whenUrgent: { text: "When sleep loss affects work", findingIds: [], strength: "some" },
        whichSegments: { text: "Working parents", findingIds: [], strength: "some" },
      },
      segments: [{ segment: "Working parents", frequency: "daily", severity: "high", workaround: "WhatsApp groups and friends", spend: "unknown", trigger: "a new sibling", barriers: "no time", urgency: "high", evidence: "some", findingIds: [] }],
      strongest: [], weakest: [], differences: [], supports: [], contradicts: [], unknowns: [], live: false, createdAt: 1,
    };
    const session = { problemBrief: brief, appliedFindingIds: [], contradictions: [{ id: "k", findingIds: ["1", "2"], summary: "Some parents say apps add screen time", createdAt: 1 }] } as unknown as ResearchSession;
    const m = deriveModel(
      idea({
        research: [session],
        evidence: [ev("p1", { dimension: "problem_severity", provenance: "customer_perspective" }), ev("n1", { dimension: "user_need", provenance: "source" }), ev("c1", { dimension: "competition", source: { title: "Huckleberry" } })],
      }),
    );
    expect(m.glance.forWhom).toBe("Parents of 2–4 year olds");
    expect(m.problem.frequency).toBe("daily");
    expect(m.problem.severity).toBe("high");
    expect(m.problem.core.kind).toBe("observation");
    expect(m.problem.core.refs).toEqual(["p1", "n1"]);
    expect(m.people[0].name).toBe("Working parents");
    expect(m.alternatives.map((a) => a.kind)).toEqual(["manual", "competitor"]);
    expect(m.alternatives[1].name).toBe("Huckleberry");
    expect(m.gaps.contradictions[0].text).toMatch(/screen time/);
    expect(m.problem.rootCauses[0].text).toMatch(/generic/);
  });
});

describe("normalizeModel (keeping the model honest)", () => {
  const base = idea({ evidence: [ev("real")] });
  it("demotes a fact with no real evidence, drops made-up refs and unknown perspectives", () => {
    const m = normalizeModel(
      {
        problem: { core: { text: "Parents lose an hour a night", kind: "fact", refs: ["made-up"] }, pains: [{ text: "Tired", kind: "observation", refs: ["real"] }] },
        solution: { proposed: { text: "A chat app", kind: "fact", refs: [] } },
        next: [{ question: "Q?", why: "w", persona: "ceo" }],
      },
      base,
    );
    expect(m.problem.core).toEqual({ text: "Parents lose an hour a night", kind: "hypothesis", refs: [] });
    expect(m.problem.pains[0]).toEqual({ text: "Tired", kind: "observation", refs: ["real"] });
    expect(m.solution.proposed.kind).toBe("hypothesis");
    expect(NEXT_PERSONAS).toContain(m.next[0].persona);
  });
  it("fills what the model left empty from what's already known, and clips long text", () => {
    const m = normalizeModel({ glance: { idea: "x".repeat(400) } }, base);
    expect(m.glance.idea.length).toBeLessThanOrEqual(160);
    expect(m.glance.forWhom).toBe("Parents of toddlers");
  });
  it("maps e1…eN citations back to evidence ids", () => {
    const raw = mapRefs({ problem: { core: { text: "t", kind: "fact", refs: ["e2", "e9", "x"] } } }, ["a", "b"]);
    expect(raw).toEqual({ problem: { core: { text: "t", kind: "fact", refs: ["b"] } } });
  });
});

describe("staleness, routing and the model's brief", () => {
  it("modelKey changes with new evidence or a finished chat, and not otherwise", () => {
    const a = idea();
    expect(modelKey(a)).toBe(modelKey(idea()));
    expect(modelKey(idea({ evidence: [ev("1")] }))).not.toBe(modelKey(a));
    expect(modelKey(idea({ conversations: [{ id: "c", personaId: "buddies", startedAt: 1, endedAt: 2, messages: [] }] }))).not.toBe(modelKey(a));
    expect(modelKey(idea({ conversations: [{ id: "c", personaId: "buddies", startedAt: 1, messages: [] }] }))).toBe(modelKey(a));
  });
  it("routes a question to who can best answer it", () => {
    expect(personaFor("Would parents pay £5 a month?")).toBe("investors");
    expect(personaFor("What's the smallest MVP we could build?")).toBe("cofounder");
    expect(personaFor("Would they switch from WhatsApp groups?")).toBe("end_user");
    expect(personaFor("What do clinical guidelines say about safety?")).toBe("domain_expert");
    expect(personaFor("How many competitors already exist?")).toBe("researcher");
    expect(investigateHref("i", "researcher", "a b")).toBe("/idea/i/research?q=a%20b");
    expect(investigateHref("i", "mentor", "q?")).toBe("/idea/i/talk/mentor?q=q%3F");
  });
  it("numbers the evidence for citation, and the output schema converts to JSON schema", () => {
    const input = modelInput(idea({ evidence: [ev("a"), ev("b")] }));
    expect(input.evidenceIds).toEqual(["a", "b"]);
    expect(input.brief.evidence.map((e) => e.ref)).toEqual(["e1", "e2"]);
    expect(() => z.toJSONSchema(ModelOutputSchema)).not.toThrow();
  });
});
