import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { buddySprite } from "./buddies";
import {
  COMPARE_T,
  DEFAULT_SPEED,
  DIFFERENCES,
  DURATION,
  FINAL,
  IDEA_WORDS,
  LEFT,
  LEFT_T,
  RIGHT,
  RIGHT_T,
  ROW_T,
  compareAt,
  leftAt,
  rightAt,
} from "./whyDemo";

const sample = (from: number, to: number, step = 0.1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const gaps = (xs: readonly number[]) => xs.slice(1).map((x, i) => x - xs[i]);

describe("the left: a general AI with personas you prompt yourself", () => {
  it("the seven perspectives, in order, faster and faster", () => {
    expect(LEFT.personas.map((p) => p.note)).toEqual(["Customer", "Founder", "Expert", "Competitor", "Investor", "Operator", "Researcher"]);
    const g = gaps(LEFT_T.personas);
    for (let i = 1; i < g.length; i++) expect(g[i]).toBeLessThanOrEqual(g[i - 1] + 1e-9);
    expect(g[0]).toBeLessThanOrEqual(1.2);
    expect(LEFT_T.personas[LEFT_T.personas.length - 1] - LEFT_T.personas[0]).toBeLessThan(5);
  });

  it("then the rest flood in, then '…and many more perspectives', then the loop you're in", () => {
    expect(Math.max(...gaps(LEFT_T.more))).toBeLessThanOrEqual(0.2);
    expect(LEFT_T.more[0]).toBeGreaterThan(LEFT_T.personas[LEFT_T.personas.length - 1]);
    expect(leftAt(LEFT_T.manyMore - 0.05)).toMatchObject({ manyMore: false, more: LEFT.more.length });
    expect(leftAt(LEFT_T.manyMore).manyMore).toBe(true);
    expect(LEFT.loop[LEFT.loop.length - 1]).toBe("You synthesize");
    expect(leftAt(LEFT_T.end).loop).toBe(LEFT.loop.length);
    expect(LEFT_T.end).toBeLessThan(16);
  });

  it("only ever piles up", () => {
    let prev = leftAt(0);
    for (const t of sample(0, DURATION, 0.25)) {
      const f = leftAt(t);
      for (const k of ["userWords", "personas", "more", "loop"] as const) expect(f[k]).toBeGreaterThanOrEqual(prev[k]);
      prev = f;
    }
  });
});

describe("the right: key perspectives, then many, then one understanding", () => {
  it("waits for the left, then Customer → Expert → Competitor → Investor → Researcher", () => {
    for (const t of sample(0, LEFT_T.end)) expect(rightAt(t).waiting).toBe(true);
    expect(RIGHT_T.start).toBeGreaterThan(LEFT_T.end);
    expect(RIGHT.key.map((k) => k.role)).toEqual(["Customer", "Expert", "Competitor", "Investor", "Researcher"]);
    expect(rightAt(RIGHT_T.key[0]).key).toBe(1);
    expect(rightAt(RIGHT_T.key[4]).key).toBe(5);
  });

  it("accelerates into '…and many more', then structured understanding, then the loop", () => {
    expect(Math.max(...gaps(RIGHT_T.more))).toBeLessThanOrEqual(0.2);
    expect(rightAt(RIGHT_T.manyMore).manyMore).toBe(true);
    expect(rightAt(RIGHT_T.understanding - 0.05).understanding).toBe(false);
    expect(rightAt(RIGHT_T.understanding).understanding).toBe(true);
    expect(rightAt(RIGHT_T.loop - 0.05).model).toBe(RIGHT.model.length);
    expect(RIGHT.loop).toEqual(["Idea", "Investigate", "Accumulate", "Connect", "Challenge", "Structure", "Identify gaps", "Investigate again"]);
    expect(rightAt(RIGHT_T.end).loop).toBe(RIGHT.loop.length);
    // Quick: the concept lands almost immediately.
    expect(RIGHT_T.end - RIGHT_T.start).toBeLessThan(20);
  });

  it("your idea types itself out on both sides", () => {
    expect(leftAt(LEFT_T.user + 1).userWords).toBeGreaterThan(0);
    expect(leftAt(LEFT_T.user + 1).userWords).toBeLessThan(IDEA_WORDS);
    expect(leftAt(LEFT_T.personas[0]).userWords).toBe(IDEA_WORDS);
    expect(rightAt(RIGHT_T.opener).userWords).toBe(IDEA_WORDS);
  });
});

describe("the difference", () => {
  it("eight, in this exact order", () => {
    expect(DIFFERENCES.map((d) => `${d.general} → ${d.investigator}`)).toEqual([
      "Isolated conversations → Accumulated context",
      "Answers your questions → Finds the questions to ask",
      "You connect the dots → Perspectives get connected",
      "A pile of conversations → Structured understanding",
      "Random perspectives → Structured perspectives",
      "You drive the AI → You focus on the idea",
      "Easy confirmation → Useful challenge",
      "Tries to please → Follows its role",
    ]);
  });

  it("each is one short sentence a side, readable in a couple of seconds, and about workflow, not intelligence", () => {
    for (const d of DIFFERENCES) {
      for (const line of [d.generalLine, d.investigatorLine]) {
        expect(line.length).toBeLessThanOrEqual(70);
        expect(line.split(/[.!?](\s|$)/).filter((x) => x && x.trim()).length).toBeLessThanOrEqual(3);
      }
      expect(`${d.general} ${d.investigator} ${d.generalLine} ${d.investigatorLine}`).not.toMatch(/smarter|can't|cannot|dumb|better model|prompt engineer/i);
    }
  });

  it("revealed one at a time after both sides, each with time to land", () => {
    expect(COMPARE_T.start).toBeGreaterThan(RIGHT_T.end);
    expect(compareAt(COMPARE_T.start - 0.05).show).toBe(false);
    expect(COMPARE_T.each).toBeGreaterThanOrEqual(3);
    DIFFERENCES.forEach((_, i) => {
      const at = COMPARE_T.rows[i];
      expect(compareAt(at).row).toBe(i);
      expect(compareAt(at).investigator).toBe(false);
      expect(compareAt(at + ROW_T.investigator).investigator).toBe(true);
      expect(compareAt(at + ROW_T.lines).lines).toBe(true);
    });
    let last = -1;
    for (const t of sample(COMPARE_T.start, DURATION)) {
      const r = compareAt(t).row;
      expect(r - last).toBeLessThanOrEqual(1);
      expect(r).toBeGreaterThanOrEqual(last);
      last = r;
    }
  });

  it("ends on the point, then the call to action", () => {
    expect(FINAL.line).toEqual(["General AI gives you perspectives.", "Investigator turns them into understanding."]);
    expect(FINAL.sub).toEqual(["You don't need to become a prompt engineer.", "You just need to keep refining your idea."]);
    expect(compareAt(COMPARE_T.final - 0.05).final).toBe(false);
    const end = compareAt(DURATION);
    expect(end).toMatchObject({ show: true, final: true, sub: true, cta: true, row: DIFFERENCES.length - 1 });
  });
});

describe("the whole thing", () => {
  it("is fast: about a minute at 1×", () => {
    expect(DEFAULT_SPEED).toBe(1);
    expect(DURATION).toBeGreaterThanOrEqual(50);
    expect(DURATION).toBeLessThanOrEqual(80);
  });

  it("every face is on disk", () => {
    for (const id of [...RIGHT.key.map((k) => k.id), ...RIGHT.more]) expect(existsSync(join(process.cwd(), "public", buddySprite(id, undefined)))).toBe(true);
    for (const f of ["explain", "think", "whoa", "unconvinced", "dreamy"]) expect(existsSync(join(process.cwd(), "public", buddySprite("nox", f)))).toBe(true);
  });
});
