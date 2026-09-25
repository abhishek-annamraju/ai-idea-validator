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

import { CAST_BY_ID, IYER_FACES, buddySprite, inferFace } from "./buddies";
import { callName, getPersona } from "./personas";
import { runFallback } from "./conversation/fallback";
import { runLive } from "./conversation/live";
import { normalizeSme, offlineSme, pickSmePerspective } from "./conversation/sme";
import { recommendNext } from "./recommend";
import { createSession, markConcluded } from "./research/director";
import { makeEmptyDimensions, type ChatMessage, type Idea } from "./types";
import type { IdeaSnapshot } from "./conversation/contract";

const snapshot: IdeaSnapshot = {
  mode: "venture",
  pitch: "An AI tool that drafts RFP responses for hospital procurement teams",
  headline: "RFP assistant for hospitals",
  understanding: "Drafting RFP responses faster",
  problem: "RFPs take procurement teams days",
  solution: "AI drafts from past responses",
  users: "Hospital procurement teams",
  domain: "healthcare procurement",
  openUnknowns: ["Would procurement heads trust an AI draft?"],
  openAssumptions: ["All hospitals answer RFPs the same way"],
};
const user = (content: string, i: number): ChatMessage => ({ id: `u${i}`, role: "user", content, createdAt: i });

describe("Dr Iyer, the SME", () => {
  it("is the Domain Expert persona, in person, in her office", () => {
    const p = getPersona("domain_expert")!;
    expect(getPersona("sme")?.id).toBe("domain_expert");
    expect(p.cast).toEqual(["iyer"]);
    expect(callName(p)).toBe("Dr Iyer");
    expect(p.environment.backdropImage).toBe("/scenes/sme-office.webp");
    expect(p.environment.arrival?.action).toBe("Come in");
    expect(p.environment.farewell?.button).toMatch(/Thank Dr Iyer/);
    expect(p.stage?.maxLines).toBe(6);
    expect(p.profile?.signatureBehaviors.join(" ")).toMatch(/You said all customers/);
    expect(p.modes).toContain("hobby");
    for (const f of ["/scenes/sme-office.webp", "/scenes/sme-arrival.webp", "/scenes/sme-farewell.webp"]) expect(existsSync(join(process.cwd(), "public", f))).toBe(true);
  });

  it("has a sprite for every face, and reads her faces from what she says", () => {
    for (const f of Object.keys(IYER_FACES)) expect(existsSync(join(process.cwd(), "public", "buddies", "iyer", `${f}.webp`))).toBe(true);
    expect(CAST_BY_ID.iyer.name).toBe("Dr Iyer");
    expect(buddySprite("iyer", "nope")).toBe("/buddies/iyer/listen.webp");
    expect(inferFace("iyer", "You said 'all customers'. That's probably not true.")).toBe("skeptic");
    expect(inferFace("iyer", "That's not a minor detail. That could change the entire product.")).toBe("point");
    expect(inferFace("iyer", "Never underestimate the spreadsheet.")).toBe("wink");
  });

  it("offline, she speaks as herself: catches imprecise words, separates problem from solution", () => {
    const open = runFallback({ action: "open", personaId: "domain_expert", idea: { ...snapshot, sme: { role: "a hospital procurement head", experience: "" } }, messages: [] });
    expect(open.messages?.every((m) => m.speaker === "iyer" && m.emotion && m.emotion in IYER_FACES)).toBe(true);
    expect(open.messages?.[0].content).toMatch(/hospital procurement head/);
    const reply = runFallback({ action: "reply", personaId: "domain_expert", idea: snapshot, messages: [user("It would automate everything for every hospital", 0)] });
    expect(reply.messages?.[0].content).toMatch(/You said "every|Which part exactly/);
    expect(reply.messages?.every((m) => m.speaker === "iyer")).toBe(true);
    // Remy is still Remy.
    const remy = runFallback({ action: "open", personaId: "mentor", idea: snapshot, messages: [] });
    expect(remy.messages?.[0].speaker).toBe("remy");
  });
});

describe("her stage, live", () => {
  beforeEach(() => completeJSON.mockReset().mockResolvedValue({ lines: [{ text: "Prediction isn't the interesting part.", emotion: "point" }], referTo: "", stoppingPoint: false }));

  it("speaks as the SME she is today, up to six lines, and opens from the research report", async () => {
    await runLive({ action: "open", personaId: "domain_expert", idea: { ...snapshot, hasResearch: true, knowledge: "THE RESEARCH TEAM'S REPORT…", sme: { role: "a hospital procurement head", experience: "25 years running procurement for a hospital group" } }, messages: [] });
    const call = completeJSON.mock.calls[0][0] as { system: string; messages: { content: unknown }[]; maxTokens: number };
    expect(call.system).toMatch(/You are Dr Iyer, speaking in person/);
    expect(call.system).toMatch(/here as a hospital procurement head \(25 years running procurement for a hospital group\)/);
    expect(call.system).toMatch(/take up to 6 short lines/);
    expect(call.system).toMatch(/mark it clearly as UNKNOWN/);
    expect(call.maxTokens).toBe(1100);
    expect(JSON.stringify(call.messages)).toMatch(/straight from the research triplets/);
  });

  it("keeps Remy's stage as it was", async () => {
    await runLive({ action: "open", personaId: "mentor", idea: snapshot, messages: [] });
    const call = completeJSON.mock.calls[0][0] as { system: string; maxTokens: number; messages: unknown };
    expect(call.system).toMatch(/as 2–4 short lines/);
    expect(call.system).toMatch(/from the notes the user shared with you/);
    expect(call.system).not.toMatch(/mark it clearly as UNKNOWN/);
    expect(call.maxTokens).toBe(900);
    expect(JSON.stringify(call.messages)).toMatch(/walked into the café/);
  });
});

describe("choosing her SME perspective", () => {
  it("picks whose lived reality would change the idea most, with a few others for later", async () => {
    completeJSON.mockReset().mockResolvedValueOnce({
      role: "a hospital procurement head",
      experience: "25 years running procurement",
      why: "Whether AI drafts fit the approval chain decides this.",
      alternates: [
        { role: "a clinical department head", lens: "clinical reality" },
        { role: "a hospital procurement head", lens: "dup" },
        { role: "a hospital CFO", lens: "budget reality" },
        { role: "a supplier bid manager", lens: "the other side" },
        { role: "one too many", lens: "x" },
      ],
    });
    const sme = await pickSmePerspective(snapshot);
    expect(sme.role).toBe("a hospital procurement head");
    expect(sme.alternates.map((a) => a.role)).toEqual(["a clinical department head", "a hospital CFO", "a supplier bid manager"]);
    expect(completeJSON.mock.calls[0][0].model).toBe("conv-model");
  });

  it("falls back to someone from the idea's field", () => {
    expect(normalizeSme(null, snapshot).role).toBe("a seasoned healthcare procurement practitioner");
    expect(offlineSme({ ...snapshot, domain: "" }).role).toMatch(/practitioner/);
  });
});

describe("after the research, she's who Nex suggests", () => {
  it("recommends Dr Iyer once the research is wrapped up", () => {
    const base: Idea = {
      id: "i", mode: "venture", status: "investigating", rawInput: "x",
      structure: { headline: "h", understanding: "", problem: "", solution: "", users: "", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "procurement" },
      dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
      conversations: [
        { id: "c1", personaId: "buddies", startedAt: 1, endedAt: 2, messages: [] },
        { id: "c2", personaId: "mentor", startedAt: 3, endedAt: 4, messages: [] },
      ],
      experiments: [], journey: [], personasVisited: ["buddies", "mentor", "researcher"], createdAt: 1, updatedAt: 1,
    };
    const s = markConcluded({ ...createSession(base), status: "complete" }, true);
    const rec = recommendNext({ ...base, research: [s] });
    expect(rec.primary.id).toBe("domain_expert");
    expect(rec.reason).toMatch(/Dr Iyer/);
  });
});
