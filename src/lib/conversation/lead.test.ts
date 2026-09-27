import { describe, it, expect } from "vitest";
import { agendaText, HAND_OVER_EVERY, leadDirection, leadsThisTurn, nextTopic } from "./lead";
import type { ChatMessage } from "../types";

const said = (n: number): ChatMessage[] =>
  Array.from({ length: n }, (_, i) => [
    { id: `p${i}`, role: "persona" as const, content: "What do they do today?", createdAt: i },
    { id: `u${i}`, role: "user" as const, content: "Spreadsheets, mostly.", createdAt: i },
  ]).flat();

describe("who drives the conversation", () => {
  it("they lead about 4 turns in 5, and hand you the wheel on the 5th", () => {
    const leads = Array.from({ length: 20 }, (_, i) => leadsThisTurn(said(i + 1)));
    expect(leads.filter(Boolean).length).toBe(16);
    expect(leadsThisTurn(said(HAND_OVER_EVERY))).toBe(false);
    expect(leadsThisTurn(said(HAND_OVER_EVERY + 1))).toBe(true);
  });
  it("a leading turn ends with their question; a hand-over invites you instead", () => {
    expect(leadDirection(said(1))).toMatch(/LEAD the conversation/);
    expect(leadDirection(said(1))).toMatch(/end the turn with ONE/);
    expect(leadDirection(said(HAND_OVER_EVERY))).toMatch(/hand the wheel to the user/);
  });
  it("the agenda is spelled out, with a nudge to cover the ground", () => {
    const t = agendaText(["why now", "who pays"]);
    expect(t).toContain("- why now");
    expect(t).toMatch(/Cover the ground/);
    expect(agendaText([])).toBe("");
  });
  it("they raise their agenda themselves: the next topic moves on every two of your replies, and wraps round", () => {
    const agenda = ["funding", "equity", "GTM"];
    expect(nextTopic(said(1), agenda)).toBe("funding");
    expect(nextTopic(said(2), agenda)).toBe("equity");
    expect(nextTopic(said(4), agenda)).toBe("GTM");
    expect(nextTopic(said(6), agenda)).toBe("funding");
    expect(leadDirection(said(2), "the table", "ONE question", agenda)).toContain("open this one yourselves next");
    expect(nextTopic(said(2), [])).toBeNull();
  });
});
