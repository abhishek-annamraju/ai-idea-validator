import { describe, it, expect } from "vitest";
import { BASE_RATE, LEFT_T, RIGHT_T, STAGES } from "./whyDemo";
import { DURATION2, JOURNEYS, PAUSE, RUN_SECONDS2, SLOW_HOLD, T2, TOOLS, frame2, widths } from "./whyDemo2";

const real = (script: number) => script / BASE_RATE;

describe("Why this investigator? 2: three journeys", () => {
  it("the first two take 15 seconds at most each; the investigation takes the most time", () => {
    expect(real(T2.chat.end - T2.chat.start)).toBeLessThanOrEqual(15);
    expect(real(T2.tools.end - T2.tools.start)).toBeLessThanOrEqual(15);
    const inv = T2.inv.end - T2.inv.start;
    expect(inv).toBeGreaterThan(2 * (T2.chat.end - T2.chat.start));
    expect(RUN_SECONDS2).toBeLessThanOrEqual(130);
  });

  it("a pause between journeys, so each ending can be read", () => {
    expect(T2.tools.start - T2.chat.end).toBeGreaterThanOrEqual(2);
    expect(T2.inv.start - T2.tools.end).toBeGreaterThanOrEqual(2);
  });

  it("they play one after the other", () => {
    expect(frame2(1).phase).toBe("chat");
    expect(frame2(T2.tools.start + 0.1).phase).toBe("tools");
    expect(frame2(T2.inv.start + 0.1).phase).toBe("investigator");
    expect(frame2(DURATION2).phase).toBe("final");
    expect(frame2(T2.tools.start - 0.1).tools.waiting).toBe(true);
    expect(frame2(T2.inv.start - 0.1).invOpen).toBe(false);
  });

  it("the regular chat plays its whole story (sped up) and ends on its verdict before the tools begin", () => {
    const end = frame2(T2.chat.end - 0.05).chat;
    expect(end.end).toBe(true);
    expect(end.stickies).toBe(frame2(T2.chat.end).chat.stickies);
    expect(frame2(T2.chat.end + 0.1).phase).toBe("chat"); // its verdict holds through the pause
    expect(LEFT_T.end).toBeGreaterThan(T2.chatPlay); // it really is sped up
  });

  it("the validation tool: prompt, then reports piling up, then a score that climbs to 62, then its verdict", () => {
    let papers = 0;
    let score = 0;
    for (let t = T2.tools.start; t < T2.tools.end; t += 0.1) {
      const f = frame2(t).tools;
      expect(f.papers).toBeGreaterThanOrEqual(papers);
      expect(f.score).toBeGreaterThanOrEqual(score);
      papers = f.papers;
      score = f.score;
    }
    expect(papers).toBe(TOOLS.papers.length);
    expect(papers).toBeGreaterThanOrEqual(10); // too many reports
    expect(frame2(T2.tools.end - 0.05).tools.stickies).toBe(TOOLS.stickies.length);
    expect(frame2(T2.tools.end - 0.05).tools.scribbles).toBeGreaterThan(0);
    expect(score).toBe(62);
    expect(frame2(T2.tools.end - 0.05).tools.end).toBe(true);
  });

  it("the investigation is the first story's right side, start to finish, with the research team's detail", () => {
    const start = frame2(T2.inv.start + 0.01).investigator;
    expect(start.waiting).toBe(false);
    expect(frame2(T2.inv.end).investigator.final).toBe(true);
    expect(T2.inv.end - T2.inv.start).toBeCloseTo(RIGHT_T.final - RIGHT_T.start + SLOW_HOLD, 5);
    // "Good ideas are slow-cooked…" lands after the opener, and the story holds while it's read.
    expect(frame2(T2.inv.slow - 0.05).slowCooked).toBe(false);
    const held = frame2(T2.inv.slow + 0.1);
    expect(held.slowCooked && held.investigator.opener).toBe(true);
    expect(frame2(T2.inv.slow + SLOW_HOLD - 0.1).investigator.stage).toBe(-1);
    expect(SLOW_HOLD).toBeGreaterThanOrEqual(3);
    let slowFor = 0;
    for (let t = T2.inv.start; t < T2.inv.end; t += 0.1) if (frame2(t).slowCooked) slowFor += 0.1;
    expect(slowFor).toBeGreaterThanOrEqual(SLOW_HOLD + 1);
    let team = false;
    for (let t = T2.inv.start; t < T2.inv.end; t += 0.2) team ||= frame2(t).team;
    expect(team).toBe(true);
    expect(STAGES.some((s) => s.key === "research")).toBe(true);
  });

  it("the investigation gets the big window; the others shrink", () => {
    const [a, b, c] = widths("investigator");
    expect(c).toBeGreaterThan(a + b);
    expect(widths("chat")[0]).toBeGreaterThan(widths("chat")[1]);
    expect(widths("tools")[1]).toBeGreaterThan(widths("tools")[0]);
  });

  it("each ends on a line you can taste, and the last screen checks eight things for each", () => {
    expect(JOURNEYS.map((j) => j.end.line)).toEqual([
      "A bland instant noodles in 2 minutes, or an overcooked steak after hours.",
      "A DIY food kit with too many ingredients and instructions.",
      "A perfectly slow-cooked biryani everyone wants.",
    ]);
    for (const j of JOURNEYS) expect(j.checks).toHaveLength(8);
    // Each list is up from the moment its journey ends: time to read it.
    expect(frame2(T2.chat.end - 0.1).chatDone).toBe(false);
    expect(frame2(T2.chat.end).chatDone).toBe(true);
    expect(frame2(T2.tools.end).toolsDone).toBe(true);
    expect(frame2(T2.inv.end).invEnd).toBe(true);
    expect(T2.final - T2.inv.end).toBeGreaterThanOrEqual(PAUSE);
    expect(frame2(DURATION2).cta).toBe(true);
    expect(DURATION2 - T2.final).toBeGreaterThanOrEqual(6);
  });
});
