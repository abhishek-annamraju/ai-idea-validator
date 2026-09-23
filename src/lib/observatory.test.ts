import { describe, it, expect } from "vitest";
import { NODE_INFO, nodeCaption, observatoryUnlocked, summarizeNode } from "./observatory";
import { makeEmptyDimensions, type Idea } from "./types";

function freshIdea(): Idea {
  const ts = 1;
  return {
    id: "i",
    mode: "venture",
    status: "captured",
    rawInput: "An AI therapist in your pocket",
    structure: {
      headline: "An AI therapist in your pocket",
      understanding: "You're exploring an app that gives people accessible mental health support.",
      problem: "Therapy is expensive and hard to access quickly.",
      solution: "An AI companion that checks in daily.",
      users: "People who can't easily get to a therapist.",
      context: "",
      motivation: "",
      potentialValue: "",
      potentialMetrics: [],
      domain: "health",
    },
    dimensions: makeEmptyDimensions(),
    evidence: [],
    assumptions: [
      { id: "a1", statement: "People would pay a monthly subscription for this.", tested: false, createdAt: ts },
      { id: "a2", statement: "Users trust an AI with their mental health.", tested: false, createdAt: ts },
    ],
    unknowns: [
      { id: "u1", question: "What regulations apply to AI mental-health advice?", resolved: false, createdAt: ts },
      { id: "u2", question: "What alternatives do people use today instead?", resolved: false, createdAt: ts },
    ],
    risks: [],
    conversations: [],
    experiments: [],
    journey: [],
    personasVisited: [],
    createdAt: ts,
    updatedAt: ts,
  };
}

describe("observatory graph before any evidence", () => {
  it("never claims evidence it doesn't have: every state stays unknown", () => {
    const idea = freshIdea();
    for (const n of NODE_INFO) {
      const s = summarizeNode(idea, n.key);
      expect(s.state).toBe("unknown");
      expect(s.evidence).toHaveLength(0);
    }
  });

  it("but isn't empty: users/problem/solution show your take, the rest their open questions", () => {
    const idea = freshIdea();
    expect(summarizeNode(idea, "users").kind).toBe("take");
    expect(summarizeNode(idea, "problem").take).toMatch(/expensive/);
    expect(summarizeNode(idea, "economics").questions.join(" ")).toMatch(/subscription/);
    expect(summarizeNode(idea, "risks").questions.join(" ")).toMatch(/regulations/);
    expect(summarizeNode(idea, "competition").questions.join(" ")).toMatch(/alternatives/);
    expect(nodeCaption(summarizeNode(idea, "idea"), idea)).toBe("2 assumptions");
    expect(nodeCaption(summarizeNode(idea, "economics"), idea)).toMatch(/question/);
  });

  it("switches a node to evidence once there is some", () => {
    const idea = freshIdea();
    idea.evidence.push({
      id: "e1",
      statement: "Two people said they'd pay",
      provenance: "user_statement",
      polarity: "supporting",
      dimension: "willingness_to_pay",
      createdAt: 2,
    });
    idea.dimensions.willingness_to_pay = { state: "some", evidenceCount: 1 };
    const s = summarizeNode(idea, "economics");
    expect(s.kind).toBe("evidence");
    expect(s.state).toBe("some");
    expect(nodeCaption(s, idea)).toBe("1 pt");
  });

  it("treats placeholder structure text as no take", () => {
    const idea = freshIdea();
    idea.structure.users = "Not yet clear";
    expect(summarizeNode(idea, "users").take).toBeUndefined();
  });
});

describe("observatory lock", () => {
  const conv = (over: Partial<Idea["conversations"][number]> = {}) => ({
    id: "c1",
    personaId: "buddies",
    startedAt: 1,
    messages: [],
    ...over,
  });
  it("stays locked until you've said something to someone", () => {
    expect(observatoryUnlocked({ conversations: [] })).toBe(false);
    // they came over and said hi, but you haven't spoken yet
    expect(
      observatoryUnlocked({ conversations: [conv({ messages: [{ id: "m", role: "persona", content: "hey", createdAt: 1 }] })] }),
    ).toBe(false);
  });
  it("opens once you've talked, or a conversation has ended", () => {
    expect(
      observatoryUnlocked({ conversations: [conv({ messages: [{ id: "m", role: "user", content: "so…", createdAt: 1 }] })] }),
    ).toBe(true);
    expect(observatoryUnlocked({ conversations: [conv({ endedAt: 2 })] })).toBe(true);
  });
});
