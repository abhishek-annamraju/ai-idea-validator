import { describe, it, expect } from "vitest";
import { z } from "zod/v4";
import {
  confidenceOf,
  deriveModel,
  investigateHref,
  isCurrentModel,
  mapRefs,
  modelInput,
  modelKey,
  normalizeModel,
  normalizePart,
  NEXT_PERSONAS,
  PART_NAMES,
  PART_SCHEMAS,
  PARTS,
  personaFor,
  plain,
} from "./ideaModel";
import { makeEmptyDimensions, type EvidenceItem, type Idea } from "./types";
import type { ResearchSession } from "./research/types";

function idea(extra: Partial<Idea> = {}): Idea {
  return {
    id: "i", mode: "venture", status: "investigating", rawInput: "x",
    structure: { headline: "Bedtime help for parents", understanding: "", problem: "Bedtime battles wear parents out", solution: "🧸 Expert-reviewed guidance **by chat**", users: "Parents of toddlers", context: "", motivation: "", potentialValue: "Calmer evenings", potentialMetrics: [], domain: "parenting" },
    dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
    conversations: [], experiments: [], journey: [], personasVisited: [], createdAt: 1, updatedAt: 1,
    ...extra,
  };
}
const ev = (id: string, over: Partial<EvidenceItem> = {}): EvidenceItem => ({ id, statement: `Statement ${id}`, provenance: "ai_inference", polarity: "supporting", createdAt: 1, ...over });

describe("confidence is counted, never claimed", () => {
  const evidence = [ev("a", { provenance: "source", source: { title: "Study" }, personaId: "researcher" }), ev("b", { provenance: "customer_perspective", personaId: "end_user" }), ev("c", { provenance: "user_statement" }), ev("x", { polarity: "contradictory" })];
  it("strong / some / weak", () => {
    expect(confidenceOf(["a", "b"], evidence).level).toBe("high");
    expect(confidenceOf(["c"], evidence).level).toBe("medium");
    expect(confidenceOf([], evidence).level).toBe("low");
    expect(confidenceOf(["a", "b", "x"], evidence).level).toBe("low");
  });
});

describe("deriveModel (offline: only what's recorded)", () => {
  it("reads at a glance, strips emojis and markdown, and never invents value, market or pricing", () => {
    const m = deriveModel(idea({ unknowns: [{ id: "u", question: "Would parents pay for this?", resolved: false, createdAt: 1 }], assumptions: [{ id: "a", statement: "Parents want expert advice.", tested: false, createdAt: 1 }] }));
    expect(m.idea).toEqual({ line: "Bedtime help for parents", does: "Expert-reviewed guidance by chat", forWhom: "Parents of toddlers" });
    expect(m.solution.hypothesis.kind).toBe("hypothesis");
    expect(m.value.primary.text).toBe(""); // the capture-time "Calmer evenings" is a guess, not established
    expect(m.market.context.text).toBe("");
    expect(m.market.size).toBe("");
    expect(m.business.whoPays.text).toBe("");
    expect(m.assumptions[0]).toMatchObject({ status: "unvalidated" });
    expect(m.next).toMatchObject({ question: "Would parents pay for this?", persona: "investors" });
  });

  it("a researched idea: problem, reality, learned, deduped contradictions", () => {
    const brief = {
      answers: Object.fromEntries(
        Object.entries({ who: "Parents of 2–4 year olds", what: "Bedtime takes over an hour most nights", howOften: "Daily for many families", severity: "High: exhausting", today: "Forums and friends' advice", whyNot: "Advice is generic", whenUrgent: "When sleep loss hits work", whichSegments: "Working parents" }).map(([k, text]) => [k, { text, findingIds: [], strength: "some" }]),
      ),
      segments: [{ segment: "Working parents", frequency: "daily", severity: "high", workaround: "WhatsApp groups and friends", spend: "unknown", trigger: "a new sibling", barriers: "no time to learn a new app", urgency: "high", evidence: "some", findingIds: [] }],
      strongest: [], weakest: [], differences: [], supports: [], contradicts: [], unknowns: [], live: false, createdAt: 1,
    };
    const dup = { id: "k", findingIds: ["1", "2"], summary: "Some parents say apps add screen time", createdAt: 1 };
    const session = { problemBrief: brief, appliedFindingIds: [], contradictions: [dup, { ...dup, id: "k2" }], synthesis: { whatChanged: ["The pain is the hour, not the knowledge"], stillUnknown: [], contradictsIdea: [], topFindingIds: [] } } as unknown as ResearchSession;
    const m = deriveModel(idea({ research: [session], evidence: [ev("p1", { dimension: "problem_severity", provenance: "customer_perspective" }), ev("n1", { dimension: "user_need", provenance: "source" })] }));
    expect(m.idea.forWhom).toBe("Parents of 2–4 year olds");
    expect(m.problem).toMatchObject({ frequency: "daily", severity: "high" });
    expect(m.problem.core).toMatchObject({ kind: "observation", refs: ["p1", "n1"] });
    expect(m.reality.patterns[0]).toMatchObject({ name: "WhatsApp groups and friends", kind: "manual" });
    expect(m.unmet.main.refs).toEqual(["n1"]);
    expect(m.barriers[0].text).toMatch(/no time/);
    expect(m.learned[0].text).toMatch(/the hour/);
    expect(m.gaps.filter((g) => g.type === "contradiction")).toHaveLength(1);
  });
});

describe("normalizePart (keeping each agent honest)", () => {
  const base = idea({ evidence: [ev("real")] });
  it("demotes an unevidenced fact, drops made-up refs, keeps solutions hypotheses, fills what's missing", () => {
    const core = normalizePart("core", { problem: { core: { text: "Parents lose an hour a night", kind: "fact", refs: ["nope"] } }, solution: { hypothesis: { text: "A chat app", kind: "fact", refs: [] }, capabilities: [{ name: "Chat", refs: ["real"] }, { name: "Library", refs: [] }] } }, base);
    expect(core.problem!.core).toEqual({ text: "Parents lose an hour a night", kind: "hypothesis", refs: [] });
    expect(core.solution!.hypothesis.kind).toBe("hypothesis");
    expect(core.solution!.capabilities).toEqual([{ name: "Chat", refs: ["real"], backed: true }, { name: "Library", refs: [], backed: false }]);
    expect(core.idea!.forWhom).toBe("Parents of toddlers");
  });
  it("no 'validated' without evidence, only routable perspectives, capped lists", () => {
    const k = normalizePart("knowledge", { assumptions: [{ text: "Parents will pay", status: "validated", area: "business", refs: [] }], gaps: Array.from({ length: 9 }, (_, i) => ({ text: `g${i}`, type: "risk", impact: "high", refs: [] })), next: { question: "Q?", why: "w", persona: "ceo" } }, base);
    expect(k.assumptions![0].status).toBe("partial");
    expect(k.gaps).toHaveLength(5);
    expect(NEXT_PERSONAS).toContain(k.next!.persona);
  });
  it("merges parts over what's recorded", () => {
    const m = normalizeModel({ market: { market: { context: { text: "Sleep apps growing", kind: "fact", refs: ["real"] }, signals: [], segments: [], size: "" } } }, base);
    expect(m.market.context).toEqual({ text: "Sleep apps growing", kind: "fact", refs: ["real"] });
    expect(m.idea.line).toBe("Bedtime help for parents");
    expect(isCurrentModel(m)).toBe(true);
    expect(isCurrentModel({ glance: {} })).toBe(false);
  });
  it("maps e1…eN citations back to evidence ids, and plain() cleans text", () => {
    expect(mapRefs({ a: { refs: ["e2", "e9", "x"] } }, ["a", "b"])).toEqual({ a: { refs: ["b"] } });
    expect(plain("❓ **What** size?")).toBe("What size?");
  });
});

describe("four small agents", () => {
  it("each part has its own small schema, together covering the whole model once", () => {
    const keys = PART_NAMES.flatMap((p) => PARTS[p]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.sort()).toEqual(Object.keys(deriveModel(idea())).sort());
    for (const p of PART_NAMES) expect(() => z.toJSONSchema(PART_SCHEMAS[p])).not.toThrow();
  });
  it("modelKey tracks new evidence and finished chats; the brief numbers evidence for citation", () => {
    expect(modelKey(idea())).toBe(modelKey(idea()));
    expect(modelKey(idea({ evidence: [ev("1")] }))).not.toBe(modelKey(idea()));
    expect(modelKey(idea({ conversations: [{ id: "c", personaId: "buddies", startedAt: 1, endedAt: 2, messages: [] }] }))).not.toBe(modelKey(idea()));
    const input = modelInput(idea({ evidence: [ev("a"), ev("b")] }));
    expect(input.evidenceIds).toEqual(["a", "b"]);
    expect(input.brief.evidence.map((e) => e.ref)).toEqual(["e1", "e2"]);
  });
  it("routes the next question to who can best answer it", () => {
    expect(personaFor("Would parents pay £5 a month?")).toBe("investors");
    expect(personaFor("How will this integrate with existing ERP?")).toBe("cofounder");
    expect(personaFor("Would they switch from WhatsApp groups?")).toBe("end_user");
    expect(personaFor("How many competitors already exist?")).toBe("researcher");
    expect(investigateHref("i", "researcher", "a b")).toBe("/idea/i/research?q=a%20b");
  });
});
