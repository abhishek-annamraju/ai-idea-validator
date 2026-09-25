import { afterEach, describe, expect, it, vi } from "vitest";
import { runMission } from "./client";
import { createSession, disciplineFinding, ingestMission, planResearch, startResearch } from "./director";
import { offlineProblemBrief } from "./fallback";
import { missionLayerIds, missionLayers } from "./playbook";
import { RESEARCHER_BY_ID } from "./team";
import { ideaKnowledge } from "../conversation/contract";
import { makeEmptyDimensions, type Idea } from "../types";
import type { ResearchFinding, ResearchSession } from "./types";

const idea = (mode: Idea["mode"] = "venture"): Idea => ({
  id: "idea1", mode, status: "investigating",
  rawInput: "An app that predicts how much stock a restaurant needs tomorrow",
  structure: { headline: "Stock forecasts", understanding: "", problem: "Restaurants over-order", solution: "Forecasts", users: "Restaurant owners", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "restaurants" },
  dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
  conversations: [], experiments: [], journey: [], personasVisited: [], createdAt: 1, updatedAt: 1,
});

const finding = (id: string, extra: Partial<ResearchFinding>): ResearchFinding => ({
  id, missionId: "m", researcherId: "problem", statement: "x", kind: "pattern", provenance: "source", polarity: "supporting",
  dimension: "user_need", sourceIds: ["s1"], confidence: "medium", relatedFindingIds: [], createdAt: 1, ...extra,
});

describe("Naya: problem, people & need", () => {
  it("asks her new question", () => {
    expect(RESEARCHER_BY_ID.problem.title).toBe("Problem, People & Need");
    expect(RESEARCHER_BY_ID.problem.coreQuestion).toMatch(/Who actually has this problem, how much do they care/);
  });

  it("runs four missions, then pulls it together without searching (hobby: two)", () => {
    const naya = (mode: Idea["mode"]) => planResearch(createSession(idea(mode))).filter((m) => m.researcherIds[0] === "problem" && m.step > 0);
    const venture = naya("venture");
    expect(venture.map((m) => m.title)).toEqual(["Find the tribe", "Find the pain & staying power", "Find the behaviour & language", "Find the trigger & the barrier", "Naya pulls it together"]);
    expect(venture[0].question).toMatch(/seniority, industry, company size/);
    const brief = venture[venture.length - 1];
    expect(brief.task).toBe("problem_brief");
    expect(missionLayerIds(brief)).toEqual([]);
    expect(naya("hobby").map((m) => m.title)).toEqual(["Find the tribe & the pain", "Find the behaviour & the barrier", "Naya pulls it together"]);
    // the pull-together runs last
    const all = planResearch(createSession(idea()));
    expect(all[all.length - 1].task).toBe("problem_brief");
  });

  it("searches from evidence, never inventing people, and tries to prove herself wrong", () => {
    const m = planResearch(createSession(idea())).find((x) => x.title === "Find the tribe")!;
    const [evidence, challenge] = missionLayers(m);
    expect(evidence.strategy).toMatch(/never invent a target persona and never infer age, income, gender/);
    expect(challenge.strategy).toMatch(/look for evidence that another \(older users\) has it more/);
    expect(challenge.strategy).toMatch(/actually adopt or pay/);
    const aarini = planResearch(createSession(idea())).find((x) => x.researcherIds[0] === "business" && x.step === 1)!;
    expect(missionLayers(aarini)[1].strategy).not.toMatch(/older users/);
  });

  it("labels evidence honestly: claims about people need a source", () => {
    const d = { researcherId: "problem", statement: "Owners of small cafes in the UK order from memory", kind: "pattern", provenance: "source", polarity: "neutral", sourceIndexes: [], confidence: "medium" };
    const unsourced = disciplineFinding({ ...d, evidenceType: "demographic_fact", segment: "small cafe owners, UK" }, []);
    expect(unsourced.ok && unsourced.finding.evidenceType).toBe("ai_inference");
    const sourced = disciplineFinding({ ...d, evidenceType: "behavioural_pattern", segment: "small cafe owners, UK" }, ["src1"]);
    expect(sourced.ok && sourced.finding.evidenceType).toBe("behavioural_pattern");
    expect(sourced.ok && sourced.finding.segment).toBe("small cafe owners, UK");
  });

  it("offline, her brief groups the evidence by segment, never scores, and says what's unknown", () => {
    const s: ResearchSession = {
      ...createSession(idea()),
      findings: [
        finding("f1", { statement: "Independent cafe owners describe over-ordering every week as costly waste", segment: "independent cafes", signal: "tribe" }),
        finding("f2", { statement: "Chain kitchen managers use a spreadsheet workaround today", segment: "chain kitchens", polarity: "contradictory" }),
        finding("f3", { statement: "Nobody we found explains why they haven't switched", kind: "unknown", provenance: "unknown", sourceIds: [] }),
      ],
    };
    const b = offlineProblemBrief(s);
    expect(b.segments.map((r) => r.segment).sort()).toEqual(["chain kitchens", "independent cafes"]);
    expect(b.leaning?.text).toMatch(/^The strongest evidence currently points toward/);
    expect(b.leaning?.text).not.toMatch(/target customer/i);
    expect(b.answers.whenUrgent.strength).toBe("unknown");
    expect(b.answers.today.findingIds).toContain("f2");
    expect(b.contradicts).toContain("Chain kitchen managers use a spreadsheet workaround today");
    expect(JSON.stringify(b)).not.toMatch(/score/i);
  });

  it("the brief lands on the session and travels to the next conversation", () => {
    let s = startResearch(createSession(idea()), []);
    s = { ...s, findings: [finding("f1", { statement: "Independent cafe owners over-order every week", segment: "independent cafes" })] };
    const m = s.missions.find((x) => x.task === "problem_brief")!;
    s = ingestMission(s, m.id, { findings: [], sources: [], moments: [], webResearch: false, brief: offlineProblemBrief(s) });
    expect(s.problemBrief?.segments[0].segment).toBe("independent cafes");
    const k = ideaKnowledge({ ...idea(), research: [s] });
    expect(k).toMatch(/WHO HAS THE PROBLEM \(Naya's brief/);
    expect(k).toMatch(/independent cafes \[some\]/);
  });
});

describe("pulling it together, live", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends her the people findings and keeps the brief the server returns", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_url: string, init?: { body?: string }) => {
      if (!init?.body) return new Response(JSON.stringify({ live: true, web: true }), { status: 200 });
      const body = JSON.parse(init.body);
      bodies.push(body);
      return new Response(JSON.stringify({ brief: { ...offlineProblemBrief(createSession(idea())), live: true } }), { status: 200 });
    });
    let s = startResearch(createSession(idea()), []);
    s = { ...s, findings: [finding("f1", { statement: "Cafe owners over-order", segment: "cafes", evidenceType: "behavioural_pattern" })] };
    const out = await runMission(s, s.missions.find((x) => x.task === "problem_brief")!);
    expect(bodies.map((b) => b.action)).toEqual(["problem_brief"]);
    expect((bodies[0].findings as { segment: string }[])[0].segment).toBe("cafes");
    expect(out.brief?.live).toBe(true);
  });
});
