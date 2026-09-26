import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { buddySprite } from "./buddies";
import { DEFAULT_SPEED, DURATION, FINAL, ILLUSTRATIVE, LEFT, LEFT_T, QUESTION_TIMES, RIGHT_T, STAGES, THINGS_LINES, leftAt, rightAt } from "./whyDemo";

const sample = (from: number, to: number, step = 0.25) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

describe("the left: a regular AI chat", () => {
  it("speeds up: the gaps between questions shrink", () => {
    const gaps = QUESTION_TIMES.slice(1).map((t, i) => t - QUESTION_TIMES[i]);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThanOrEqual(gaps[i - 1] + 1e-9);
    expect(gaps[0]).toBeGreaterThan(1.2);
    expect(gaps[gaps.length - 1]).toBeLessThanOrEqual(0.3);
  });

  it("only ever piles up, and ends in overload", () => {
    let prev = leftAt(0);
    for (const t of sample(0, DURATION)) {
      const f = leftAt(t);
      for (const k of ["questions", "thingsShown", "books", "branches", "stickies", "scribbles"] as const) expect(f[k]).toBeGreaterThanOrEqual(prev[k]);
      prev = f;
    }
    expect(leftAt(LEFT_T.end - 0.1).end).toBe(false);
    const end = leftAt(LEFT_T.end);
    expect(end.end).toBe(true);
    expect(end.questions).toBe(LEFT.questions.length);
    expect(end.things).toBe(true);
    expect(end.thingsShown).toBe(THINGS_LINES);
  });
});

describe("one after the other", () => {
  it("the investigation waits for the regular chat to finish", () => {
    for (const t of sample(0, LEFT_T.end)) {
      const r = rightAt(t);
      expect(r.waiting).toBe(true);
      expect(r.stage).toBe(-1);
      expect(r.user).toBe(false);
      expect(leftAt(t).dim).toBe(false);
    }
    expect(RIGHT_T.start).toBeGreaterThan(LEFT_T.end);
    expect(rightAt(RIGHT_T.start).waiting).toBe(false);
    expect(leftAt(RIGHT_T.start).dim).toBe(true);
  });

  it("the investigation is the slower of the two: every perspective gets time to land", () => {
    expect(RIGHT_T.stage).toBeGreaterThanOrEqual(10);
    expect(RIGHT_T.stage * STAGES.length).toBeGreaterThan(LEFT_T.end * 2);
  });
});

describe("the right: one perspective at a time", () => {
  it("stages come in order, one at a time, and finished ones join the trail", () => {
    let last = -1;
    for (const t of sample(0, DURATION)) {
      const f = rightAt(t);
      expect(f.stage).toBeGreaterThanOrEqual(last);
      expect(f.stage - last).toBeLessThanOrEqual(1);
      last = f.stage;
      if (f.stage >= 0 && f.stage < STAGES.length) expect(f.done).toBe(f.stage);
    }
    expect(rightAt(RIGHT_T.stages - 0.1).stage).toBe(-1);
    expect(rightAt(RIGHT_T.final).done).toBe(STAGES.length);
  });

  it("each stage has time to land: its result shows before the next arrives", () => {
    STAGES.forEach((s, i) => {
      const end = RIGHT_T.stages + (i + 1) * RIGHT_T.stage - 0.05;
      const f = rightAt(end);
      expect(f.stage).toBe(i);
      expect(f.landed).toBe(true);
      expect(f.tags).toBe(s.tags.length);
    });
  });

  it("the idea only moves forward, and the final state comes after the last stage", () => {
    let evo = -2;
    for (const t of sample(0, DURATION)) {
      const f = rightAt(t);
      expect(f.evolution).toBeGreaterThanOrEqual(evo);
      evo = f.evolution;
      if (f.final) expect(f.done).toBe(STAGES.length);
    }
    expect(evo).toBe(STAGES.length - 1);
  });
});

describe("the script", () => {
  it("keeps each perspective short: a one-word persona, one line, two tags; Kai and Maya together", () => {
    expect(STAGES.map((s) => s.key)).toEqual(["besties", "remy", "research", "sme", "customers", "investors", "cofounders"]);
    expect(STAGES[0].people).toEqual(["kai", "maya"]);
    for (const s of STAGES) {
      expect(s.role.split(/\s+/)).toHaveLength(1);
      expect(s.line.length).toBeLessThanOrEqual(80);
      expect(s.tags).toHaveLength(2);
    }
  });

  it("every face is on disk", () => {
    for (const s of STAGES)
      for (const id of s.people) expect(existsSync(join(process.cwd(), "public", buddySprite(id, undefined)))).toBe(true);
    for (const f of ["explain", "think", "whoa", "unconvinced", "dreamy", "idea"]) expect(existsSync(join(process.cwd(), "public", buddySprite("nox", f)))).toBe(true);
  });

  it("is short, labelled as a demo, and never claims validation", () => {
    expect(DURATION).toBeGreaterThanOrEqual(60);
    expect(DURATION).toBeLessThanOrEqual(170);
    // At the default pace, about a minute and a half.
    expect(DURATION / DEFAULT_SPEED).toBeLessThanOrEqual(100);
    expect(ILLUSTRATIVE).toMatch(/Illustrative/);
    const all = JSON.stringify({ STAGES, FINAL });
    expect(all).not.toMatch(/\bvalidated\b/i);
    expect(FINAL.unknowns.length).toBeGreaterThanOrEqual(2);
    expect(FINAL.understand.length).toBeGreaterThanOrEqual(3);
  });
});
