import { describe, it, expect, vi } from "vitest";

const completeJSON = vi.fn();
vi.mock("./ai/claude", () => ({
  completeJSON: (o: unknown) => completeJSON(o),
  completeText: vi.fn(),
  conversationModel: () => "conv-model",
  researchModel: () => "research-model",
  searchModel: () => "search-model",
  claudeAvailable: () => true,
  supportsEffort: () => false,
  thinkingParam: () => undefined,
  claude: () => null,
}));

import { CAST_BY_ID } from "./buddies";
import { PERSPECTIVES, getPersona } from "./personas";
import { runFallback } from "./conversation/fallback";
import { runLive } from "./conversation/live";
import { TEAM_SYSTEM } from "./research/live";
import { SEARCH_PLAYBOOK } from "./research/playbook";
import { createSession, planResearch } from "./research/director";
import { RESEARCHER_BY_ID } from "./research/team";
import { makeEmptyDimensions, type ChatMessage, type Idea } from "./types";
import type { IdeaSnapshot } from "./conversation/contract";

const snapshot: IdeaSnapshot = {
  mode: "venture",
  pitch: "An AI that predicts how much stock a restaurant needs tomorrow",
  headline: "Stock forecasts for restaurants",
  understanding: "Less waste on quiet nights",
  problem: "Restaurants over-order",
  solution: "AI forecasts tomorrow's order",
  users: "Restaurant owners",
  domain: "restaurants",
  openUnknowns: ["Who decides what gets ordered?"],
  openAssumptions: ["Owners would follow a forecast"],
};

describe("each perspective has its own lane", () => {
  it("Kai checks real-world behaviour; Maya checks whether it can work technically", () => {
    expect(CAST_BY_ID.kai.vibe).toMatch(/Would this actually work for a real person or business\?/);
    expect(CAST_BY_ID.kai.vibe).toMatch(/workarounds and habits/);
    expect(CAST_BY_ID.kai.vibe).toMatch(/NOT a market researcher, tech expert, investor or domain expert/);
    expect(CAST_BY_ID.maya.vibe).toMatch(/Does this actually make sense technically and logically\?/);
    expect(CAST_BY_ID.maya.vibe).toMatch(/what data it needs/);
    expect(CAST_BY_ID.maya.sayings).toContain("Why are we using AI here? What problem does the AI actually solve?");
    // identities unchanged
    expect(CAST_BY_ID.kai.occupation).toBe("chef");
    expect(CAST_BY_ID.maya.role).toBe("the bullshit detector");
  });

  it("the buddies' prompt keeps them in their lanes and knows who does what", async () => {
    completeJSON.mockReset().mockResolvedValue({ lines: [{ speaker: "kai", emotion: "smug", text: "Hmm." }] });
    await runLive({ action: "open", personaId: "buddies", idea: snapshot, messages: [] });
    const call = completeJSON.mock.calls[0][0] as { system: string };
    expect(call.system).toContain(PERSPECTIVES);
    expect(call.system).toMatch(/getting reliable inventory data is the hard part/);
    expect(call.system).toMatch(/never an interrogation/);
  });

  it("Remy finds what we're really trying to figure out, building on what's known, without playing guru", async () => {
    const remy = getPersona("mentor")!;
    expect(remy.systemPrompt).toMatch(/Your core question: "What are we actually trying to figure out\?"/);
    expect(remy.systemPrompt).toMatch(/is food waste actually the problem you're solving\? Or is it poor purchasing\?/);
    expect(remy.systemPrompt).toMatch(/Turn findings into better questions, never summaries/);
    expect(remy.systemPrompt).toContain(PERSPECTIVES);
    expect(remy.stage?.openingAfterResearch).toMatch(/Don't summarise the report/);
    completeJSON.mockReset().mockResolvedValue({ lines: [{ text: "Hm.", emotion: "listen" }], referTo: "", stoppingPoint: false });
    await runLive({ action: "open", personaId: "mentor", idea: { ...snapshot, hasResearch: true, knowledge: "REPORT" }, messages: [] });
    expect(JSON.stringify(completeJSON.mock.calls[0][0].messages)).toMatch(/pick ONE finding/);
    const offline = runFallback({ action: "open", personaId: "mentor", idea: { ...snapshot, hasResearch: true }, messages: [] });
    expect(offline.messages?.map((m) => m.content).join(" ")).toMatch(/what are we actually trying to figure out/i);
  });

  it("the triplets gather evidence and leave the judgment to the user", () => {
    expect(TEAM_SYSTEM).toMatch(/never "Is this a good startup\?"/);
    expect(TEAM_SYSTEM).toMatch(/supporting AND contradicting evidence/);
    expect(TEAM_SYSTEM).toContain(PERSPECTIVES);
    expect(SEARCH_PLAYBOOK).toMatch(/What's actually happening out there\?/);
    expect(RESEARCHER_BY_ID.problem.looksFor).toMatch(/triggers/);
    expect(RESEARCHER_BY_ID.business.looksFor).toMatch(/Never just a list of competitors/);
    expect(RESEARCHER_BY_ID.technology.looksFor).toMatch(/human involvement/);
  });

  it("their missions cover the whole brief", () => {
    const idea: Idea = {
      id: "i", mode: "venture", status: "investigating", rawInput: snapshot.pitch,
      structure: { headline: snapshot.headline, understanding: "", problem: snapshot.problem, solution: "", users: "", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "restaurants" },
      dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
      conversations: [], experiments: [], journey: [], personasVisited: [], createdAt: 1, updatedAt: 1,
    };
    const q = (id: string) => planResearch(createSession(idea)).filter((m) => m.researcherIds[0] === id && m.step === 1).map((m) => m.question).join(" ");
    expect(q("problem")).toMatch(/how often/i);
    expect(q("problem")).toMatch(/become urgent/);
    expect(q("problem")).toMatch(/Why haven't they solved it already/);
    expect(q("business")).toMatch(/who pays today/);
    expect(q("business")).toMatch(/find and buy/);
    expect(q("business")).toMatch(/commercial demand/);
    expect(q("technology")).toMatch(/data/);
    expect(q("technology")).toMatch(/workflow run today/);
    expect(q("technology")).toMatch(/compliance/);
  });

  it("offline, Kai talks behaviour and Maya talks tech", () => {
    const history: ChatMessage[] = [];
    const kai: string[] = [];
    const maya: string[] = [];
    for (let i = 0; i < 6; i++) {
      history.push({ id: `u${i}`, role: "user", content: `thought ${i}`, createdAt: i });
      for (const m of runFallback({ action: "reply", personaId: "buddies", idea: snapshot, messages: history }).messages ?? []) {
        (m.speaker === "kai" ? kai : maya).push(m.content);
        history.push(m);
      }
    }
    expect(kai.join(" ")).toMatch(/would people actually do that|habits|busy day/i);
    expect(maya.join(" ")).toMatch(/data|AI actually solve|build a version/i);
  });
});
