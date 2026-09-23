import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { BUDDY_CAST, EXPRESSION_NAMES, buddySprite, inferExpression, isExpression } from "./buddies";
import { getPersona, canonicalPersonaId } from "./personas";
import { runFallback } from "./conversation/fallback";
import { recommendNext } from "./recommend";
import { makeEmptyDimensions, type ChatMessage, type Idea } from "./types";
import type { ConverseRequest, IdeaSnapshot } from "./conversation/contract";

const snapshot: IdeaSnapshot = {
  mode: "hobby",
  pitch: "I want an app that helps home cooks use up leftovers before they spoil",
  headline: "An app that helps home cooks use up leftovers",
  understanding: "You're exploring an app that helps home cooks use up leftovers.",
  problem: "Home cooks throw away food before using it.",
  solution: "An app that suggests recipes from leftovers.",
  users: "Home cooks",
  domain: "food & hospitality",
  openUnknowns: ["Would people actually open an app for leftovers?"],
  openAssumptions: ["Home cooks feel guilty about wasting food."],
};

function req(action: ConverseRequest["action"], messages: ChatMessage[] = []): ConverseRequest {
  return { action, personaId: "buddies", idea: snapshot, messages };
}

function user(text: string, i: number): ChatMessage {
  return { id: `u${i}`, role: "user", content: text, createdAt: i };
}

describe("buddies cast & expressions", () => {
  it("has a sprite on disk for every expression of every buddy", () => {
    for (const c of BUDDY_CAST) {
      for (const e of EXPRESSION_NAMES) {
        const file = join(process.cwd(), "public", buddySprite(c.id, e));
        expect(existsSync(file), file).toBe(true);
      }
    }
  });

  it("falls back to a safe sprite for unknown speakers or faces", () => {
    expect(buddySprite("nobody", "nonsense")).toBe("/buddies/kai/grin.webp");
    expect(isExpression("laugh")).toBe(true);
    expect(isExpression("rage")).toBe(false);
  });

  it("infers a fitting face from the text", () => {
    expect(inferExpression("hahaha okay that's great")).toBe("laugh");
    expect(inferExpression("wait, what? no way")).toBe("surprised");
    expect(inferExpression("ooh what if it was tiny")).toBe("idea");
  });

  it("the old best_friend id resolves to the buddies", () => {
    expect(getPersona("best_friend")?.id).toBe("buddies");
    expect(canonicalPersonaId("best_friend")).toBe("buddies");
  });
});

describe("buddies group chat (offline engine)", () => {
  it("opens with both buddies speaking, each line with a valid face", () => {
    const lines = runFallback(req("open")).messages ?? [];
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(new Set(lines.map((l) => l.speaker))).toEqual(new Set(["kai", "maya"]));
    for (const l of lines) expect(isExpression(l.emotion)).toBe(true);
  });

  it("feels like three friends talking: no fixed order, not always both, at most one question", () => {
    const history: ChatMessage[] = [];
    const speakerSets: string[][] = [];
    for (let turn = 0; turn < 6; turn++) {
      history.push(user(`here is my thought number ${turn}, it matters a lot to me`, turn));
      const lines = runFallback(req("reply", history)).messages ?? [];
      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.filter((l) => l.content.includes("?")).length).toBeLessThanOrEqual(1);
      for (const l of lines) {
        expect(["kai", "maya"]).toContain(l.speaker);
        expect(isExpression(l.emotion)).toBe(true);
      }
      speakerSets.push(lines.map((l) => l.speaker!));
      history.push(...lines);
    }
    // sometimes only one of them answers…
    expect(speakerSets.some((set) => new Set(set).size === 1)).toBe(true);
    // …sometimes both, and either of them can go first.
    expect(speakerSets.some((set) => new Set(set).size === 2)).toBe(true);
    expect(new Set(speakerSets.map((set) => set[0])).size).toBe(2);
  });

  it("gives Kai and Maya distinct roles in the cast", () => {
    const [kai, maya] = BUDDY_CAST;
    expect(kai.occupation).toMatch(/chef/);
    expect(maya.occupation).toMatch(/analyst/);
    expect(kai.sayings).toContain("Fine. I hate that I like this.");
  });

  it("addresses you directly, never as 'they'", () => {
    const history: ChatMessage[] = [user("I think busy parents would love this", 1)];
    const lines = runFallback(req("reply", history)).messages ?? [];
    for (const l of lines) expect(l.content).not.toMatch(/\bthe user\b/i);
  });
});

describe("single personas talk, not interrogate", () => {
  it("every third reply shares a take instead of asking", () => {
    const history: ChatMessage[] = [];
    const questionsAtEnd: boolean[] = [];
    for (let turn = 0; turn < 3; turn++) {
      history.push(user(`thought number ${turn} about the idea`, turn));
      const res = runFallback({ action: "reply", personaId: "mentor", idea: snapshot, messages: history });
      const lines = res.messages ?? [];
      expect(lines.length).toBe(2); // arrives as two texts
      questionsAtEnd.push(lines[1].content.trim().endsWith("?"));
      history.push(...lines);
    }
    expect(questionsAtEnd.filter((q) => !q).length).toBeGreaterThanOrEqual(1);
  });
});

describe("first suggestion", () => {
  it("a fresh idea recommends hanging out with your buddies", () => {
    const ts = Date.now();
    const idea: Idea = {
      id: "i",
      mode: "venture",
      status: "captured",
      rawInput: "x",
      structure: {
        headline: "x", understanding: "", problem: "", solution: "", users: "", context: "",
        motivation: "", potentialValue: "", potentialMetrics: [], domain: "general",
      },
      dimensions: makeEmptyDimensions(),
      evidence: [], assumptions: [], unknowns: [], risks: [], conversations: [],
      experiments: [], journey: [], personasVisited: [], createdAt: ts, updatedAt: ts,
    };
    expect(recommendNext(idea).primary.id).toBe("buddies");
  });
});

describe("saying goodbye", () => {
  it("both buddies say one goodbye each, with emojis and a waving/hugging face", () => {
    const res = runFallback(req("farewell", [user("Gotta go meet the mentor!", 1)]));
    const lines = res.messages ?? [];
    expect(lines.map((m) => m.speaker)).toEqual(["kai", "maya"]);
    expect(lines.every((m) => /\p{Extended_Pictographic}/u.test(m.content))).toBe(true);
    expect(lines.map((m) => m.emotion)).toEqual(["wave", "hug"]);
  });
});

