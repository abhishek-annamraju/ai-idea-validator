import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { beatAfter, reactionFace, speakDuration, stageState } from "./hangout";
import { EXPRESSION_NAMES } from "./buddies";
import { NEX_EMOTIONS } from "./nex";
import type { ChatMessage } from "./types";

let n = 0;
const line = (speaker: string, content: string, emotion?: string): ChatMessage => ({
  id: `m${++n}`,
  role: "persona",
  speaker,
  emotion,
  content,
  createdAt: n,
});
const you = (content: string): ChatMessage => ({ id: `u${++n}`, role: "user", content, createdAt: n });
const cast = ["kai", "maya"];
const idle = { awaiting: false, userTyping: false };

describe("hangout stage", () => {
  it("only shows the current exchange in the bubbles — what you just said clears the room", () => {
    const before = [line("kai", "Who's paying? 🤨", "sideeye"), line("maya", "Fair question 👀", "nerd")];
    const s1 = stageState(cast, before, idle);
    expect(s1.cast.map((c) => c.lines.length)).toEqual([1, 1]);
    const s2 = stageState(cast, [...before, you("Restaurants would.")], idle);
    expect(s2.cast.every((c) => c.lines.length === 0)).toBe(true);
    expect(s2.lastUser?.content).toBe("Restaurants would.");
  });

  it("the speaker wears their own face; the listener reacts to it", () => {
    const said = line("maya", "Wait, what's that based on? 🤔", "sideeye");
    const s = stageState(cast, [said], idle);
    const maya = s.cast.find((c) => c.id === "maya")!;
    const kai = s.cast.find((c) => c.id === "kai")!;
    expect(maya.speaking).toBe(true);
    expect(maya.face).toBe("sideeye");
    expect(kai.speaking).toBe(false);
    expect(kai.face).toBe(reactionFace("kai", "sideeye", said.id));
  });

  it("reactions and waiting faces vary from line to line, but hold steady for one line", () => {
    const reactions = new Set(Array.from({ length: 30 }, (_, i) => reactionFace("kai", "grin", `m-${i}`)));
    expect(reactions.size).toBeGreaterThan(1);
    expect(reactionFace("maya", "point", "x1")).toBe(reactionFace("maya", "point", "x1"));
    const waiting = new Set(
      Array.from({ length: 20 }, (_, i) => stageState(cast, [line("kai", "hm", "grin"), you(`thought ${i}`)], { awaiting: true, userTyping: false }).cast[1].face),
    );
    expect(waiting.size).toBeGreaterThan(1);
  });

  it("everyone thinks while waiting and listens while you type — never 'typing'", () => {
    const msgs = [line("kai", "Go on then 🍳", "grin")];
    const pondering = stageState(cast, msgs, { awaiting: true, userTyping: false }).cast;
    expect(pondering.every((c) => c.thinking && ["think", "hmm"].includes(c.face))).toBe(true);
    const typing = stageState(cast, msgs, { awaiting: false, userTyping: true }).cast;
    expect(typing.every((c) => !c.thinking && c.face !== "think")).toBe(true);
  });

  it("keeps every line each person said since you last spoke, oldest first (the bubbles scroll)", () => {
    const s = stageState(cast, [line("kai", "a", "grin"), line("kai", "b", "smug"), line("kai", "c", "laugh")], idle);
    expect(s.cast[0].lines.map((m) => m.content)).toEqual(["a", "b", "c"]);
  });

  it("has a valid reaction for every expression, for both buddies", () => {
    for (const who of cast)
      for (const e of EXPRESSION_NAMES) expect(EXPRESSION_NAMES).toContain(reactionFace(who, e));
  });

  it("paces lines slowly enough to read along: longer lines take longer, within sane bounds", () => {
    const line = "Like, is it a smarter questionnaire, an AI model, an actual clinician in the loop?"; // 84 chars
    // words appear no faster than ~20 characters a second…
    expect(speakDuration(line)).toBeGreaterThanOrEqual(line.length * 50);
    // …and there's at least a second and a half to take it in before anyone else speaks
    expect(beatAfter(line) - speakDuration(line)).toBeGreaterThanOrEqual(1500);
    expect(speakDuration("Huh.")).toBeGreaterThanOrEqual(1200);
    expect(beatAfter("x".repeat(120))).toBeGreaterThan(beatAfter("Okay."));
    expect(beatAfter("x".repeat(1000))).toBeLessThanOrEqual(12000);
  });

  it("has a Nex sprite on disk for every emotion", () => {
    for (const e of NEX_EMOTIONS) expect(existsSync(join(process.cwd(), "public", "nex", `${e}.webp`)), e).toBe(true);
  });
});
