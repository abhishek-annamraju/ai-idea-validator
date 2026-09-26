import { describe, it, expect } from "vitest";
import { explorationOf, pickerOrder, recommendNext } from "./recommend";
import { getPersona, personasForMode } from "./personas";
import { createSession, markConcluded } from "./research/director";
import { makeEmptyDimensions, type ChatMessage, type ConversationRecord, type Idea } from "./types";

const said: ChatMessage = { id: "u", role: "user", content: "hi", createdAt: 1 };
const talk = (personaId: string, done: boolean): ConversationRecord => ({
  id: `c-${personaId}`,
  personaId,
  startedAt: 1,
  messages: [said],
  ...(done ? { endedAt: 2, result: { before: "", after: "a", changes: [], newEvidence: [], newAssumptions: [], newUnknowns: [], resolvedUnknowns: [], newRisks: [], dimensionUpdates: [], sources: [] } } : {}),
});
function idea(extra: Partial<Idea> = {}): Idea {
  return {
    id: "i", mode: "venture", status: "investigating", rawInput: "x",
    structure: { headline: "h", understanding: "", problem: "", solution: "", users: "", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "general" },
    dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
    conversations: [], experiments: [], journey: [], personasVisited: [], createdAt: 1, updatedAt: 1,
    ...extra,
  };
}

describe("who you've explored", () => {
  it("new → visited → discussed", () => {
    const i = idea({ conversations: [talk("buddies", true), talk("mentor", false)] });
    expect(explorationOf(i, "buddies")).toBe("discussed");
    expect(explorationOf(i, "remy")).toBe("visited");
    expect(explorationOf(i, "investors")).toBe("new");
  });

  it("the research team: under way is visited, concluded is discussed", () => {
    const base = idea();
    expect(explorationOf({ ...base, research: [createSession(base)] }, "researcher")).toBe("visited");
    expect(explorationOf({ ...base, research: [markConcluded({ ...createSession(base), status: "complete" }, true)] }, "researcher")).toBe("discussed");
  });

  it("the picker lists unexplored first (Nex's pick on top), then visited, then discussed, without whoever you're with", () => {
    const i = idea({ conversations: [talk("buddies", true), talk("mentor", false)], personasVisited: ["buddies"] });
    const order = pickerOrder(i, personasForMode("venture"), "end_user");
    const statuses = order.map((x) => x.status);
    expect(statuses).toEqual([...statuses].sort((a, b) => ["new", "visited", "discussed"].indexOf(a) - ["new", "visited", "discussed"].indexOf(b)));
    expect(order[order.length - 1].persona.id).toBe("buddies");
    expect(order.some((x) => x.persona.id === "end_user")).toBe(false);
    const pick = recommendNext(i).primary.id;
    if (explorationOf(i, pick) === "new" && pick !== "end_user") expect(order[0].persona.id).toBe(pick);
    expect(order.filter((x) => x.suggested).length).toBeLessThanOrEqual(1);
  });
});

describe("the Competitor is retired", () => {
  it("isn't offered anywhere, but old links still resolve", () => {
    expect(personasForMode("venture").some((p) => p.id === "competitor")).toBe(false);
    expect(getPersona("competitor")?.hidden).toBe(true);
    const contradictory = idea();
    contradictory.dimensions.competition = { ...contradictory.dimensions.competition, state: "contradictory" };
    contradictory.dimensions.differentiation = { ...contradictory.dimensions.differentiation, state: "contradictory" };
    const rec = recommendNext({ ...contradictory, conversations: [talk("buddies", true)], personasVisited: ["buddies", "mentor"] });
    expect([rec.primary.id, ...rec.alternates.map((p) => p.id)]).not.toContain("competitor");
  });
});
