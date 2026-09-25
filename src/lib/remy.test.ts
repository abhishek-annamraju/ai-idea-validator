import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { CAST_BY_ID, REMY_FACES, buddySprite, faceNames, hasFace, inferFace, isExpression } from "./buddies";
import { callName, canonicalPersonaId, getPersona } from "./personas";
import { runFallback } from "./conversation/fallback";
import { normalizeBurst, normalizeSuggestion } from "./conversation/live";
import { stageState } from "./hangout";
import { getSender } from "./messages";
import { recommendNext } from "./recommend";
import { makeEmptyDimensions, type ChatMessage, type Idea } from "./types";
import type { ConverseRequest, IdeaSnapshot } from "./conversation/contract";

const snapshot: IdeaSnapshot = {
  mode: "venture",
  pitch: "A tool that predicts how much stock a restaurant needs tomorrow",
  headline: "Restaurant demand prediction",
  understanding: "You're exploring a tool that predicts restaurant demand.",
  problem: "Restaurants over-order and waste food.",
  solution: "Predict tomorrow's demand.",
  users: "Restaurant owners",
  domain: "food & hospitality",
  openUnknowns: ["Would owners trust a prediction over their own gut?"],
  openAssumptions: ["Restaurants want a prediction rather than a decision."],
};

const user = (content: string, i: number): ChatMessage => ({ id: `u${i}`, role: "user", content, createdAt: i });

/** Talk to Remy (offline engine): your lines in, his replies appended. */
function chat(lines: string[]) {
  let history: ChatMessage[] = [];
  const turns = lines.map((l, i) => {
    history = [...history, user(l, i)];
    const res = runFallback({ action: "reply", personaId: "mentor", idea: snapshot, messages: history });
    history = [...history, ...(res.messages ?? [])];
    return res;
  });
  return { turns, history };
}

const req = (action: ConverseRequest["action"], messages: ChatMessage[] = []): ConverseRequest => ({
  action,
  personaId: "mentor",
  idea: snapshot,
  messages,
});

const DISCOURAGING = /(bad idea|won'?t work|nobody will buy|you'?re wrong|you should (definitely )?(build|not build)|don'?t build)/i;
const QUESTIONNAIRE = /(target market|\bTAM\b|competitive advantage|business model\?)/i;

describe("Remy, the mentor", () => {
  it("is the mentor persona: a generalist at the café, and old links still work", () => {
    const remy = getPersona("mentor")!;
    expect(remy.name).toBe("Remy");
    expect(callName(remy)).toBe("Remy");
    expect(remy.cast).toEqual(["remy"]);
    expect(remy.role).toMatch(/^Mentor/);
    expect(remy.role).not.toMatch(/guru|business expert|entrepreneurship expert/i);
    expect(canonicalPersonaId("remy")).toBe("mentor");
    expect(remy.environment.backdropImage).toBe("/scenes/cafe.webp");
    expect(remy.profile?.limitations.join(" ")).toMatch(/not the researcher/i);
  });

  it("has a sprite for every face, and never falls back to someone else's", () => {
    for (const f of Object.keys(REMY_FACES)) {
      expect(existsSync(join(process.cwd(), "public", "buddies", "remy", `${f}.webp`))).toBe(true);
    }
    expect(buddySprite("remy", "wave")).toBe("/buddies/remy/listen.webp"); // not one of his faces → his usual
    expect(buddySprite("kai", "wave")).toBe("/buddies/kai/wave.webp"); // Kai unchanged
    for (const line of ["I don't know, honestly", "haha fair", "Exactly.", "What would have to be true?"]) {
      expect(hasFace("remy", inferFace("remy", line))).toBe(true);
    }
  });

  it("starts naturally, like a person — no questionnaire", () => {
    const res = runFallback(req("open"));
    const said = (res.messages ?? []).map((m) => m.content).join(" ");
    expect(res.messages?.length).toBeGreaterThan(0);
    for (const m of res.messages ?? []) {
      expect(m.speaker).toBe("remy");
      expect(hasFace("remy", m.emotion)).toBe(true);
    }
    expect(said).not.toMatch(QUESTIONNAIRE);
  });

  it("asks at most one question a turn, sometimes none, and never discourages", () => {
    const { turns } = chat([
      "I think every restaurant would use this",
      "It predicts exactly how much they need",
      "AI makes this possible now",
      "It would reduce food waste",
      "They'd have to trust the recommendation",
      "Owners are busy",
      "I guess it saves them time",
      "It's pretty simple really",
    ]);
    let noQuestion = 0;
    for (const t of turns) {
      const said = (t.messages ?? []).map((m) => m.content).join(" ");
      expect(said).not.toMatch(DISCOURAGING);
      expect(said).not.toMatch(QUESTIONNAIRE);
      const questions = (said.match(/\?/g) ?? []).length;
      expect(questions).toBeLessThanOrEqual(1);
      if (questions === 0) noQuestion++;
      for (const m of t.messages ?? []) expect(hasFace("remy", m.emotion)).toBe(true);
    }
    expect(noQuestion).toBeGreaterThan(0);
  });

  it("asks the question underneath the question, and thinks a step further", () => {
    const { turns } = chat(["Every restaurant would use this", "AI makes this possible now", "We automate the ordering"]);
    const said = turns.map((t) => (t.messages ?? []).map((m) => m.content).join(" "));
    expect(said[0]).toMatch(/wonderfully large customer segment/i);
    expect(said[1]).toMatch(/same AI capability/i);
    expect(said[2]).toMatch(/and then what happens/i);
  });

  it("doesn't answer questions of fact from memory: he says it needs checking and points to research", () => {
    const { turns } = chat(["How big is the market for this, and has anyone tried it recently?"]);
    const t = turns[0];
    const said = (t.messages ?? []).map((m) => m.content).join(" ");
    expect(said).toMatch(/verify|research question/i);
    expect(said).not.toMatch(/\d/); // no invented numbers
    expect(t.suggestion).toEqual(expect.objectContaining({ kind: "refer", personaId: "researcher" }));
  });

  it("recommends someone else when they'd help more — once — and the conversation carries on", () => {
    const { turns } = chat([
      "Would they actually pay for it though?",
      "I really wonder if they'd pay for it",
      "Anyway, the owners are my friends",
    ]);
    expect(turns[0].suggestion).toEqual(expect.objectContaining({ kind: "refer", personaId: "end_user" }));
    expect(turns[1].suggestion?.personaId).not.toBe("end_user"); // doesn't nag
    expect(turns[2].messages?.length).toBeGreaterThan(0); // you can keep talking
  });

  it("offers a natural stopping point after a while, without ending anything", () => {
    const { turns } = chat(Array.from({ length: 9 }, (_, i) => `Thought number ${i + 1} about the owners`));
    const pause = turns.findIndex((t) => t.suggestion?.kind === "pause");
    expect(pause).toBeGreaterThanOrEqual(5);
    expect(turns[pause + 1]?.messages?.length).toBeGreaterThan(0);
  });

  it("wraps up honestly: nothing claimed as fact", () => {
    const res = runFallback(req("conclude", [user("It reduces waste", 1)]));
    expect(res.result?.after).toBeTruthy();
    for (const e of res.result?.newEvidence ?? []) expect(["fact", "source"]).not.toContain(e.provenance);
  });
});

describe("Remy, live model output is held to his faces and referrals", () => {
  it("keeps every line his, with one of his own faces", () => {
    const lines = normalizeBurst(
      [
        { speaker: "maya", emotion: "grin", text: "Exactly is a dangerous word." },
        { speaker: "remy", emotion: "curious", text: "Why does the restaurant need the prediction?" },
      ],
      ["remy"],
    );
    expect(lines.map((l) => l.speaker)).toEqual(["remy", "remy"]);
    expect(lines.every((l) => hasFace("remy", l.emotion))).toBe(true);
    expect(lines[1].emotion).toBe("curious");
  });

  it("only refers to people he can refer to", () => {
    const remy = getPersona("mentor")!;
    expect(normalizeSuggestion(remy, "tech_expert", false)).toEqual(expect.objectContaining({ kind: "refer", personaId: "cofounder" }));
    expect(normalizeSuggestion(remy, "cofounder", false)?.personaId).toBe("cofounder");
    expect(normalizeSuggestion(remy, "made_up_guru", false)).toBeUndefined();
    expect(normalizeSuggestion(remy, "", true)?.kind).toBe("pause");
    expect(normalizeSuggestion(remy, "", false)).toBeUndefined();
  });
});

describe("Remy on stage and around the app", () => {
  it("thinks, listens and greets with his own faces", () => {
    const hi = stageState(["remy"], [], { awaiting: false, userTyping: false });
    expect(hi.cast[0].face).toBe("warm");
    expect(stageState(["remy"], [], { awaiting: true, userTyping: false }).cast[0].face).toBe("think");
    expect(stageState(["remy"], [], { awaiting: false, userTyping: true }).cast[0].face).toBe("listen");
    for (const f of faceNames("remy")) expect(buddySprite("remy", f)).toBe(`/buddies/remy/${f}.webp`);
  });

  it("texts you as Remy, with his face", () => {
    const s = getSender("mentor")!;
    expect(s.name).toBe("Remy");
    expect(s.type).toBe("mentor");
    expect(s.avatar).toEqual({ kind: "image", src: "/buddies/remy/warm.webp" });
    // Kai and Maya still text as your friends
    expect(getSender("kai")?.type).toBe("friend");
  });

  it("is recommended once the buddies have had their say, and not again after you've met", () => {
    const base: Idea = {
      id: "i",
      mode: "venture",
      status: "captured",
      rawInput: snapshot.pitch,
      structure: {
        headline: snapshot.headline,
        understanding: snapshot.understanding,
        problem: snapshot.problem,
        solution: snapshot.solution,
        users: snapshot.users,
        context: "",
        motivation: "",
        potentialValue: "",
        potentialMetrics: [],
        domain: snapshot.domain,
      },
      dimensions: makeEmptyDimensions(),
      evidence: [],
      assumptions: [],
      unknowns: [],
      risks: [],
      conversations: [],
      experiments: [],
      journey: [],
      personasVisited: [],
      createdAt: 1,
      updatedAt: 1,
    };
    expect(recommendNext(base).primary.id).toBe("buddies");
    const afterBuddies: Idea = {
      ...base,
      conversations: [{ id: "c1", personaId: "buddies", startedAt: 1, endedAt: 2, messages: [] }],
      personasVisited: ["buddies"],
    };
    const rec = recommendNext(afterBuddies);
    expect(rec.primary.id).toBe("mentor");
    expect(rec.reason).toMatch(/Remy/);
    const afterRemy: Idea = {
      ...afterBuddies,
      conversations: [...afterBuddies.conversations, { id: "c2", personaId: "mentor", startedAt: 3, endedAt: 4, messages: [] }],
      personasVisited: ["buddies", "mentor"],
    };
    expect(recommendNext(afterRemy).primary.id).not.toBe("mentor");
  });

  it("leaves Kai and Maya exactly as they were", () => {
    expect(CAST_BY_ID.kai.moods.pondering).toBe("hmm");
    const res = runFallback({ action: "reply", personaId: "buddies", idea: snapshot, messages: [user("hi", 1)] });
    for (const m of res.messages ?? []) {
      expect(["kai", "maya"]).toContain(m.speaker);
      expect(isExpression(m.emotion)).toBe(true);
    }
    expect(res.suggestion).toBeUndefined();
  });
});
