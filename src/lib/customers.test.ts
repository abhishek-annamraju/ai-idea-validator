import { describe, it, expect, vi, beforeEach } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

const completeJSON = vi.fn();
vi.mock("./ai/claude", () => ({
  completeJSON: (o: unknown) => completeJSON(o),
  completeText: vi.fn(),
  conversationModel: () => "conv-model",
  claudeAvailable: () => true,
}));

import { CUSTOMER_FACES, buddySprite, CAST_BY_ID, inferFace } from "./buddies";
import { CUSTOMERS, CUSTOMER_IDS, offlineTrio } from "./customers";
import { getPersona, personasForMode } from "./personas";
import { runFallback } from "./conversation/fallback";
import { runLive, ownThread } from "./conversation/live";
import { normalizeTrio } from "./conversation/customerPick";
import { recommendNext } from "./recommend";
import { createSession, markConcluded } from "./research/director";
import { makeEmptyDimensions, type ChatMessage, type CustomerTrio, type Idea } from "./types";
import type { IdeaSnapshot } from "./conversation/contract";

const snapshot: IdeaSnapshot = {
  mode: "venture",
  pitch: "An AI therapy companion for between sessions, offered through employers",
  headline: "AI therapy companion",
  understanding: "",
  problem: "People feel alone between therapy sessions",
  solution: "An AI companion",
  users: "People in therapy",
  domain: "mental health",
  openUnknowns: [],
  openAssumptions: [],
};
const trio: CustomerTrio = {
  mira: { role: "a therapy client who has tried three wellbeing apps", situation: "Sees a therapist weekly.", detail: "a journaling app and her therapist's worksheets" },
  asha: { role: "a product designer who tries every new AI tool", situation: "Early adopter.", detail: "AI assistants and habit apps" },
  rohan: { role: "Head of People at a 400-person software company", situation: "Owns the wellbeing budget.", detail: "budget owner; IT security and procurement sign off" },
};
const line = (thread: string, role: ChatMessage["role"], content: string, i: number): ChatMessage => ({ id: `${thread}${i}`, role, content, thread, speaker: role === "persona" ? thread : undefined, createdAt: i });
const history: ChatMessage[] = [
  line("mira", "user", "SECRET-MIRA: my own thought", 1),
  line("mira", "persona", "I use a journaling app.", 2),
  line("asha", "user", "SECRET-ASHA: would you try it?", 3),
  line("rohan", "user", "SECRET-ROHAN: would HR buy it?", 4),
];

describe("the Customer Trio", () => {
  it("replaces the Potential Customer: three people on three private calls", () => {
    const p = getPersona("end_user")!;
    expect(getPersona("economic_buyer")?.id).toBe("end_user");
    expect(p.panel).toBe(true);
    expect(p.simulated).toBeFalsy();
    expect(p.systemPrompt).not.toMatch(/simulated/i);
    expect(p.cast).toEqual(["mira", "asha", "rohan"]);
    expect(p.environment.arrival?.action).toBe("Join the calls");
    expect(personasForMode("venture").map((x) => x.id)).toContain("end_user");
    expect(CUSTOMERS.mira.coreQuestion).toBe("Why would I change from what I already use?");
    expect(CUSTOMERS.asha.coreQuestion).toMatch(/interesting enough/);
    expect(CUSTOMERS.rohan.coreQuestion).toMatch(/buy, approve and deploy/);
  });

  it("has a video frame for every face, and a room for each call", () => {
    for (const id of CUSTOMER_IDS) {
      for (const f of Object.keys(CUSTOMER_FACES[id])) expect(existsSync(join(process.cwd(), "public", buddySprite(id, f)))).toBe(true);
      expect(existsSync(join(process.cwd(), "public", "customers", "rooms", `${id}.webp`))).toBe(true);
    }
    expect(buddySprite("rohan", "nope")).toBe("/customers/rohan/listen.webp");
    expect(inferFace("rohan", "Security would need to sign off first.")).toMatch(/weighing|explain/);
    expect(inferFace("asha", "Okay, but that's just a wrapper.")).toBe("skeptic");
    expect(CAST_BY_ID.mira.name).toBe("Mira");
  });

  describe("privacy, live", () => {
    beforeEach(() => completeJSON.mockReset().mockResolvedValue({ lines: [{ emotion: "doubt", text: "I've tried that already." }] }));

    it("each call only ever sends its own lines, and knows only its own identity", async () => {
      for (const id of CUSTOMER_IDS) {
        completeJSON.mockClear();
        const res = await runLive({ action: "reply", personaId: "end_user", idea: snapshot, messages: history, thread: id, customers: trio });
        const call = completeJSON.mock.calls[0][0] as { system: string; messages: unknown };
        const sent = JSON.stringify(call.messages);
        for (const other of CUSTOMER_IDS.filter((x) => x !== id)) expect(sent).not.toContain(`SECRET-${other.toUpperCase()}`);
        expect(sent).toContain(`SECRET-${id.toUpperCase()}`);
        expect(call.system).toContain(trio[id].role);
        expect(call.system).toMatch(/PRIVATE 1:1 VIDEO CALL/);
        expect(call.system).not.toMatch(/you are (explicitly )?a simulated/i);
        expect(call.system).toMatch(/Never mention, imagine or refer to other customers/);
        expect(res.messages?.every((m) => m.thread === id && m.speaker === id)).toBe(true);
      }
      expect(ownThread(history, "asha").map((m) => m.id)).toEqual(["asha3"]);
    });

    it("the wrap-up keeps the calls apart and every view attributed", async () => {
      completeJSON.mockReset().mockResolvedValue({
        before: "b", after: "a", changes: [], newAssumptions: [], newUnknowns: [], resolvedUnknowns: [], newRisks: [], dimensionUpdates: [],
        newEvidence: [{ statement: "Mira (existing solution user) distrusts AI for this", provenance: "simulated", polarity: "contradictory", dimension: "user_need" }],
      });
      const res = await runLive({ action: "conclude", personaId: "end_user", idea: snapshot, messages: history, customers: trio });
      const prompt = (completeJSON.mock.calls[0][0] as { messages: { content: string }[] }).messages[0].content;
      expect(prompt).toMatch(/PRIVATE CALL WITH MIRA \(existing solution user; a therapy client/);
      expect(prompt).toMatch(/never "customers don't trust AI"/);
      expect(res.result?.newEvidence[0].provenance).toBe("customer_perspective");
    });
  });

  it("offline, each call answers only from its own thread, in character", () => {
    const mira = runFallback({ action: "open", personaId: "end_user", idea: snapshot, messages: [], thread: "mira", customers: trio });
    expect(mira.messages?.[0].content).toMatch(/I'm Mira, a therapy client/);
    expect(mira.messages?.every((m) => m.thread === "mira")).toBe(true);
    const rohan = runFallback({ action: "reply", personaId: "end_user", idea: snapshot, messages: history, thread: "rohan", customers: trio });
    expect(rohan.messages?.every((m) => m.speaker === "rohan" && m.thread === "rohan")).toBe(true);
    const r = runFallback({ action: "conclude", personaId: "end_user", idea: snapshot, messages: history, customers: trio }).result!;
    expect(r.newEvidence.every((e) => e.provenance === "customer_perspective")).toBe(true);
    expect(r.newEvidence.map((e) => e.statement).join(" ")).toMatch(/^Mira \(existing solution user\)/);
    expect(r.newEvidence.some((e) => /^customers\b/i.test(e.statement))).toBe(false);
  });

  it("who they are comes from the idea (and falls back honestly)", () => {
    const t = normalizeTrio({ mira: { role: " a nurse who uses a spreadsheet ", situation: "s", detail: "d" }, asha: { role: "", situation: "", detail: "" }, rohan: trio.rohan }, snapshot);
    expect(t.mira.role).toBe("a nurse who uses a spreadsheet");
    expect(t.asha.role).toBe(offlineTrio(snapshot).asha.role);
    expect(t.rohan.detail).toMatch(/budget owner/);
  });

  it("comes after Dr Iyer in the journey", () => {
    const base: Idea = {
      id: "i", mode: "venture", status: "investigating", rawInput: "x",
      structure: { headline: "h", understanding: "", problem: "", solution: "", users: "", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "d" },
      dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
      conversations: [
        { id: "c1", personaId: "buddies", startedAt: 1, endedAt: 2, messages: [] },
        { id: "c2", personaId: "mentor", startedAt: 3, endedAt: 4, messages: [] },
        { id: "c3", personaId: "domain_expert", startedAt: 5, endedAt: 6, messages: [] },
      ],
      experiments: [], journey: [], personasVisited: ["buddies", "mentor", "researcher", "domain_expert"], createdAt: 1, updatedAt: 1,
    };
    const s = markConcluded({ ...createSession(base), status: "complete" }, true);
    const rec = recommendNext({ ...base, research: [s] });
    expect(rec.primary.id).toBe("end_user");
    expect(rec.reason).toMatch(/Mira, Asha and Rohan/);
  });
});
