import { describe, it, expect } from "vitest";
import { REACTION_MAX_WORDS, applyTurnShape, pickTurnShape, turnDirection } from "./turnShape";
import type { ChatMessage } from "../types";

const cast = ["kai", "maya"];
let n = 0;
const you = (content: string): ChatMessage => ({ id: `u${++n}`, role: "user", content, createdAt: n });
const says = (speaker: string, content: string): ChatMessage => ({ id: `p${++n}`, role: "persona", speaker, content, createdAt: n });

function history(turns: number, lastSpeaker = "kai", userText = "hmm") {
  const out: ChatMessage[] = [says(lastSpeaker, "hello")];
  for (let i = 0; i < turns; i++) out.push(you(userText));
  return out;
}

describe("who talks this turn", () => {
  it("both of them talk often, with a mix of one-voice turns", () => {
    const kinds = Array.from({ length: 12 }, (_, i) => pickTurnShape(history(i + 1), cast).kind);
    expect(kinds.filter((k) => k === "both").length).toBeGreaterThanOrEqual(5);
    expect(kinds).toContain("solo_react");
    expect(kinds).toContain("solo");
  });

  it("asks for a balanced mood, whoever's talking", () => {
    const name = (id: string) => id;
    expect(turnDirection({ kind: "both" }, name)).toMatch(/Balance the mood/);
    expect(turnDirection({ kind: "solo", lead: "kai", quiet: "maya" }, name)).toMatch(/balanced/);
  });

  it("whoever you address by name answers; otherwise whoever didn't just speak", () => {
    const named = pickTurnShape([says("maya", "hi"), you("Kai, be honest with me")], cast);
    if (named.kind !== "both") expect(named.lead).toBe("kai");
    const other = pickTurnShape([says("kai", "hi"), you("what do you think")], cast);
    if (other.kind !== "both") expect(other.lead).toBe("maya");
  });

  it("tells the model the shape in plain words", () => {
    expect(turnDirection({ kind: "solo", lead: "kai", quiet: "maya" }, (id) => id.toUpperCase())).toMatch(/ONLY KAI speaks/);
  });
});

describe("holding the model to the shape", () => {
  const burst = [says("maya", "Wait, what's that based on?"), says("kai", "Thank you 👆"), says("maya", "And another long point here about things")];

  it("solo keeps only the lead's lines", () => {
    const out = applyTurnShape(burst, { kind: "solo", lead: "maya", quiet: "kai" });
    expect(out.every((m) => m.speaker === "maya")).toBe(true);
  });

  it("solo + reaction keeps a short reaction, in order, and drops a long one", () => {
    const out = applyTurnShape(burst, { kind: "solo_react", lead: "maya", reactor: "kai" });
    expect(out.map((m) => m.speaker)).toEqual(["maya", "kai", "maya"]);
    const long = [says("maya", "Point"), says("kai", "Well actually here is a whole new long argument about it")];
    expect(applyTurnShape(long, { kind: "solo_react", lead: "maya", reactor: "kai" }).map((m) => m.speaker)).toEqual(["maya"]);
    expect("Well actually here is a whole".split(" ").length).toBeLessThanOrEqual(REACTION_MAX_WORDS);
  });

  it("if the model ignored who should lead, the first speaker leads rather than losing the turn", () => {
    const out = applyTurnShape([says("kai", "Me first"), says("maya", "Me too")], { kind: "solo", lead: "maya", quiet: "kai" });
    expect(out.length).toBeGreaterThan(0);
  });
});
