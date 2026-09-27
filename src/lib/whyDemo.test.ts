import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { buddySprite } from "./buddies";
import { COMPARE_T, DIFFERENCES, compareAt, BASE_RATE, RUN_SECONDS, DEFAULT_SPEED, DURATION, IDEA_WORDS, FINAL, ILLUSTRATIVE, LEFT, LEFT_T, QUESTION_TIMES, RIGHT_T, STAGES, STAGE_STARTS, THINGS_LINES, FULL_STAGES, QUICK_STAGE, TOTAL, TOTAL_LABEL, leftAt, rightAt, stageLength, timeLabel } from "./whyDemo";

const sample = (from: number, to: number, step = 0.25) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

describe("the left: a regular AI chat", () => {
  it("speeds up: the gaps between questions shrink", () => {
    const gaps = QUESTION_TIMES.slice(1).map((t, i) => t - QUESTION_TIMES[i]);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThanOrEqual(gaps[i - 1] + 1e-9);
    expect(gaps[0]).toBeGreaterThanOrEqual(0.9);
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

  it("piles up fast: every sticky, tag and book is up before the end", () => {
    const f = leftAt(LEFT_T.end - 1);
    expect(f.stickies).toBe(LEFT.stickies.length);
    expect(f.branches).toBe(LEFT.branches.length);
    expect(f.books).toBe(LEFT.books.length);
    expect(LEFT_T.stickyEvery).toBeLessThanOrEqual(1.5);
    expect(LEFT_T.branchEvery).toBeLessThanOrEqual(0.5);
  });

  it("keeps rolling: the stickies slap on fast, and the verdict lands right after the pile-up ends", () => {
    const lastSticky = LEFT_T.stickies + (LEFT.stickies.length - 1) * LEFT_T.stickyEvery;
    expect(LEFT_T.stickyEvery).toBeLessThanOrEqual(0.6);
    expect(lastSticky - LEFT_T.stickies).toBeLessThanOrEqual(4.5);
    expect(leftAt(lastSticky - 0.01).stickies).toBe(LEFT.stickies.length - 1);
    const lastPile = Math.max(lastSticky, LEFT_T.thingsEnd, LEFT_T.branches + (LEFT.branches.length - 1) * LEFT_T.branchEvery, LEFT_T.books + (LEFT.books.length - 1) * LEFT_T.bookEvery);
    expect(LEFT_T.end - lastPile).toBeGreaterThan(0);
    expect(LEFT_T.end - lastPile).toBeLessThanOrEqual(1.5);
  });

  it("the clock: ten minutes in, overwhelmed; then hours later", () => {
    let prev = 0;
    for (const t of sample(0, LEFT_T.end - 0.1)) {
      const f = leftAt(t);
      expect(f.minutes).toBeGreaterThanOrEqual(prev);
      expect(f.hoursLater).toBe(false);
      prev = f.minutes;
    }
    expect(leftAt(LEFT_T.end - 0.3).minutes).toBe(9);
    expect(leftAt(LEFT_T.end).minutes).toBe(10);
    expect(leftAt(LEFT_T.end).hoursLater).toBe(true);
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

  it("up to the researchers each perspective gets time to land; the rest flash by", () => {
    expect(STAGES[FULL_STAGES - 1].key).toBe("research");
    STAGES.forEach((s, i) => (i < FULL_STAGES ? expect(stageLength(s)).toBeGreaterThanOrEqual(8) : expect(stageLength(s)).toBe(QUICK_STAGE)));
    expect(QUICK_STAGE).toBeLessThanOrEqual(1.5);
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
      const end = STAGE_STARTS[i] + stageLength(s) - 0.05;
      const f = rightAt(end);
      expect(f.stage).toBe(i);
      expect(f.landed).toBe(true);
      expect(f.quick).toBe(i >= FULL_STAGES);
      // The quick ones are faces, name and persona only.
      expect(f.tags).toBe(i < FULL_STAGES ? s.tags.length : 0);
      if (i >= FULL_STAGES) expect(f.line).toBe(false);
    });
    for (let i = 1; i < STAGE_STARTS.length; i++) expect(STAGE_STARTS[i]).toBeGreaterThan(STAGE_STARTS[i - 1]);
  });

  it("no dead air: once a perspective lands, their ideal time fills the pause, then the next one comes", () => {
    STAGES.slice(0, FULL_STAGES).forEach((s, i) => {
      const len = stageLength(s);
      let on = -1;
      for (let local = 0; local < len; local += 0.05) {
        const f = rightAt(STAGE_STARTS[i] + local);
        if (f.time && on < 0) on = local;
        if (f.time) expect(f.landed).toBe(true);
      }
      expect(on).toBeGreaterThan(0);
      expect(len - on).toBeGreaterThanOrEqual(2.5);
      expect(len - on).toBeLessThanOrEqual(3.5);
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
  it("keeps each perspective short: a one-word persona, one \"We'll / I'll…\" line, and three things to discuss", () => {
    expect(STAGES.map((s) => s.key)).toEqual(["besties", "remy", "research", "sme", "customers", "investors", "cofounders"]);
    expect(STAGES[0].people).toEqual(["kai", "maya"]);
    for (const s of STAGES) {
      expect(s.role.split(/\s+/)).toHaveLength(1);
      expect(s.line).toMatch(/^(We'll|I'll) /);
      expect(s.line.length).toBeLessThanOrEqual(90);
      expect(s.tags).toHaveLength(3);
      expect(["We", "I"]).toContain(s.voice);
      expect(s.minutes[0]).toBeLessThan(s.minutes[1]);
      expect(s.promise).toMatch(s.voice === "I" ? /^I'll / : /^we'll /);
      expect(s.promise.length).toBeLessThanOrEqual(40);
    }
    expect(timeLabel(STAGES[4])).toBe("15–20 min each");
    expect(timeLabel(STAGES[2])).toBe("45–60 min");
    expect(TOTAL).toEqual([250, 335]);
    expect(TOTAL_LABEL).toBe("About 4–6 hours");
  });

  it("each line streams in, word by word, before the tags", () => {
    STAGES.slice(0, FULL_STAGES).forEach((s, i) => {
      const start = STAGE_STARTS[i];
      let prev = 0;
      let full = -1;
      for (let local = 0; local < stageLength(s); local += 0.1) {
        const f = rightAt(start + local);
        expect(f.words).toBeGreaterThanOrEqual(prev);
        prev = f.words;
        if (f.tags > 0 && full < 0) full = f.words;
      }
      expect(full).toBe(s.line.split(/\s+/).length);
      const mid = rightAt(start + 2.3);
      expect(mid.words).toBeGreaterThan(0);
      expect(mid.words).toBeLessThan(s.line.split(/\s+/).length);
    });
  });

  it("no summary at the end of the right side: straight to the comparison, one difference at a time", () => {
    for (const t of [RIGHT_T.final - 0.1, RIGHT_T.final, RIGHT_T.final + 0.3]) {
      expect(rightAt(t).band).toBe(false);
    }
    expect(compareAt(RIGHT_T.final).show).toBe(false);
    expect(COMPARE_T.start - RIGHT_T.final).toBeLessThanOrEqual(1);
    expect(compareAt(COMPARE_T.start).show).toBe(true);
    let prev = 0;
    for (let t = COMPARE_T.start; t <= DURATION; t += 0.1) {
      const c = compareAt(t);
      expect(c.rows).toBeGreaterThanOrEqual(prev);
      expect(c.rows - prev).toBeLessThanOrEqual(1);
      prev = c.rows;
      if (c.line) expect(c.rows).toBe(DIFFERENCES.length);
    }
    expect(prev).toBe(DIFFERENCES.length);
    expect(compareAt(DURATION).cta).toBe(true);
    expect(COMPARE_T.each).toBeGreaterThanOrEqual(2);
  });

  it("the comparison: eight differences, each labelled, short on both sides", () => {
    expect(DIFFERENCES.map((d) => d.label)).toEqual(["Context", "Questions", "Synthesis", "Structure", "Perspectives", "Focus", "Challenge", "Behavior"]);
    for (const d of DIFFERENCES) {
      expect(d.general.split(/\s+/).length).toBeLessThanOrEqual(5);
      expect(d.investigator.split(/\s+/).length).toBeLessThanOrEqual(6);
    }
  });

  it("your idea types itself out on both sides before anyone answers", () => {
    const mid = leftAt(LEFT_T.user + 1);
    expect(mid.userWords).toBeGreaterThan(0);
    expect(mid.userWords).toBeLessThan(IDEA_WORDS);
    expect(leftAt(LEFT_T.reply).userWords).toBe(IDEA_WORDS);
    expect(leftAt(QUESTION_TIMES[0]).questions).toBe(1);
    expect(QUESTION_TIMES[0]).toBeGreaterThan(LEFT_T.reply);
    expect(rightAt(RIGHT_T.opener).userWords).toBe(IDEA_WORDS);
    expect(rightAt(RIGHT_T.user + 1).userWords).toBeLessThan(IDEA_WORDS);
  });


  it("every face is on disk", () => {
    for (const s of STAGES)
      for (const id of s.people) expect(existsSync(join(process.cwd(), "public", buddySprite(id, undefined)))).toBe(true);
    for (const f of ["explain", "think", "whoa", "unconvinced", "dreamy", "idea"]) expect(existsSync(join(process.cwd(), "public", buddySprite("nox", f)))).toBe(true);
  });

  it("is short, labelled as a demo, and never claims validation", () => {
    // "1×" plays the script at 0.75, a calmer pace to read along.
    expect(DEFAULT_SPEED).toBe(1);
    expect(BASE_RATE).toBe(0.75);
    expect(RUN_SECONDS).toBe(Math.round(DURATION / 0.75));
    expect(DURATION).toBeGreaterThanOrEqual(70);
    expect(DURATION).toBeLessThanOrEqual(100);
    expect(ILLUSTRATIVE).toMatch(/Illustrative/);
    const all = JSON.stringify({ STAGES, FINAL });
    expect(all).not.toMatch(/\bvalidated\b/i);
    expect(FINAL.unknowns.length).toBeGreaterThanOrEqual(2);
    expect(FINAL.understand.length).toBeGreaterThanOrEqual(3);
  });
});
