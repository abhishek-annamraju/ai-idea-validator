import { describe, it, expect, vi, beforeEach } from "vitest";

const completeJSON = vi.fn();
vi.mock("./ai/claude", () => ({
  completeJSON: (o: unknown) => completeJSON(o),
  completeText: vi.fn(),
  conversationModel: () => "conv-model",
  claudeAvailable: () => true,
}));

import { inferExpression, inferFace, varyFace } from "./buddies";
import { getPersona, personasForMode } from "./personas";
import { normalizeBurst, runLive } from "./conversation/live";
import { runFallback } from "./conversation/fallback";
import { recommendNext, researchState, visitedPersonaIds } from "./recommend";
import { nexNotePose, nexPoseFor } from "./nex";
import { createSession, markConcluded } from "./research/director";
import { makeEmptyDimensions, type ChatMessage, type ConversationRecord, type Idea } from "./types";
import type { IdeaSnapshot } from "./conversation/contract";

const convo = (personaId: string, i: number): ConversationRecord => ({ id: `c${i}`, personaId, startedAt: i, endedAt: i + 1, messages: [] });

function idea(extra: Partial<Idea> = {}): Idea {
  return {
    id: "i", mode: "venture", status: "investigating", rawInput: "x",
    structure: { headline: "h", understanding: "", problem: "", solution: "", users: "", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "procurement" },
    dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
    conversations: [], experiments: [], journey: [], personasVisited: [], createdAt: 1, updatedAt: 1,
    ...extra,
  };
}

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

describe("the journey", () => {
  it("suggests buddies → Remy → research → back into the research room → Dr Iyer", () => {
    expect(recommendNext(idea()).primary.id).toBe("buddies");
    const afterBuddies = idea({ conversations: [convo("buddies", 1)], personasVisited: ["buddies"] });
    expect(recommendNext(afterBuddies).primary.id).toBe("mentor");
    const afterRemy = idea({ conversations: [convo("buddies", 1), convo("mentor", 3)], personasVisited: ["buddies", "mentor"] });
    expect(recommendNext(afterRemy).primary.id).toBe("researcher");

    const running = { ...afterRemy, research: [createSession(afterRemy)] };
    expect(researchState(running)).toBe("active");
    const rec = recommendNext(running);
    expect(rec.primary.id).toBe("researcher");
    expect(rec.reason).toMatch(/room/i);

    const done = { ...afterRemy, research: [markConcluded({ ...createSession(afterRemy), status: "complete" }, true)] };
    expect(researchState(done)).toBe("done");
    expect(recommendNext(done).primary.id).toBe("domain_expert");
  });

  it("lists who to talk to in the new order; old names still resolve", () => {
    expect(personasForMode("venture").map((p) => p.id)).toEqual([
      "buddies", "mentor", "researcher", "domain_expert", "end_user", "investors", "cofounder", "competitor",
    ]);
    expect(getPersona("economic_buyer")?.id).toBe("end_user");
    expect(getPersona("business_expert")?.id).toBe("investors");
    expect(getPersona("tech_expert")?.id).toBe("cofounder");
    expect(getPersona("skeptic")?.hidden).toBe(true);
    expect(getPersona("investors")?.systemPrompt).toMatch(/regulat/i);
  });
});

describe("livelier faces", () => {
  it("doesn't read the word 'idea' as a lightbulb, and rotates faces for plain lines", () => {
    expect(inferExpression("So my idea is for restaurants.")).not.toBe("idea");
    expect(inferExpression("Ooh, what if it texted them?")).toBe("idea");
    const plain = ["Okay then.", "Restaurants, right.", "Tell me more about the kitchen.", "Sure thing.", "Mm, the owners.", "Right, Fridays.", "It depends on the chef."];
    expect(new Set(plain.map((t) => inferExpression(t, "kai"))).size).toBeGreaterThan(1);
    expect(new Set(plain.map((t) => inferFace("remy", t))).size).toBeGreaterThan(1);
    expect(new Set(plain.map((t) => inferFace("iyer", t))).size).toBeGreaterThan(1);
  });

  it("swaps a face someone just wore, or one used more than twice in a turn", () => {
    const lines = normalizeBurst(
      [
        { speaker: "kai", emotion: "point", text: "Exactly." },
        { speaker: "maya", emotion: "point", text: "Yes." },
        { speaker: "kai", emotion: "point", text: "Told you." },
      ],
      undefined,
      4,
      { maya: "point" },
    );
    expect(lines.map((l) => l.emotion)).toEqual(["point", expect.not.stringMatching(/^point$/), expect.not.stringMatching(/^point$/)]);
    expect(varyFace("iyer", "listen", ["notes"])).not.toMatch(/^(listen|notes)$/);
    // A face label echoed back from the history is dropped from the text.
    expect(normalizeBurst([{ speaker: "kai", emotion: "smug", text: "[smug]: Told you." }])[0].content).toBe("Told you.");
  });

  it("gives Nex a pose that fits the moment, not always the pointing finger", () => {
    const poses = [
      nexPoseFor({ ended: 0, research: "none", next: "buddies" }),
      nexPoseFor({ ended: 2, research: "active", next: "researcher" }),
      nexPoseFor({ ended: 2, research: "done", next: "domain_expert" }),
      nexPoseFor({ ended: 1, research: "none", next: "mentor" }),
      nexPoseFor({ ended: 3, research: "done", next: "end_user", state: "unknown" }),
      nexPoseFor({ ended: 3, research: "done", next: "end_user", state: "contradictory" }),
    ];
    expect(poses).toEqual(["happy", "nerd", "star", "calm", "confused", "surprised"]);
    expect(nexNotePose("laugh", "m1")).toBe("happy");
    expect(new Set(Array.from({ length: 12 }, (_, i) => nexNotePose("grinless", `m${i}`))).size).toBeGreaterThan(1);
  });
});

describe("the model sees the faces already worn", () => {
  beforeEach(() => completeJSON.mockReset().mockResolvedValue({ lines: [{ speaker: "kai", emotion: "smug", text: "Told you." }] }));

  it("labels each past line with its face", async () => {
    const messages: ChatMessage[] = [
      { id: "a", role: "persona", speaker: "kai", emotion: "sideeye", content: "Who pays?", createdAt: 1 },
      { id: "b", role: "user", content: "Restaurants.", createdAt: 2 },
    ];
    const out = await runLive({ action: "reply", personaId: "buddies", idea: snapshot, messages });
    const call = completeJSON.mock.calls[0][0] as { messages: unknown; system: string };
    expect(JSON.stringify(call.messages)).toMatch(/Kai \[sideeye\]: Who pays\?/);
    expect(call.system).not.toMatch(/exactly 👆/);
    expect(out?.messages?.length).toBeGreaterThan(0);
  });
});

describe("Dr Iyer guides, not just critiques", () => {
  it("is told to point the way, and does so offline", () => {
    const p = getPersona("domain_expert")!;
    expect(p.systemPrompt).toMatch(/a guide, not a critic/);
    expect(p.stage?.point).toMatch(/every other turn/);
    expect(p.systemPrompt).toMatch(/If I were you, I'd spend two mornings/);
    const turns: ChatMessage[] = [];
    const said: string[] = [];
    for (const [i, t] of ["The owners are busy", "They order on Mondays", "Kitchen managers do it", "It's a mess"].entries()) {
      turns.push({ id: `u${i}`, role: "user", content: t, createdAt: i });
      const r = runFallback({ action: "reply", personaId: "domain_expert", idea: { ...snapshot, openAssumptions: [] }, messages: turns });
      said.push((r.messages ?? []).map((m) => m.content).join(" "));
      turns.push(...(r.messages ?? []));
    }
    // A direction at least every other turn.
    const guiding = said.filter((s) => /If I were you|Here's where I'd look|start where|find three people|settle it first|test that first/i.test(s));
    expect(guiding.length).toBeGreaterThanOrEqual(2);
    const bye = runFallback({ action: "farewell", personaId: "domain_expert", idea: snapshot, messages: turns });
    expect(bye.messages?.map((m) => m.content).join(" ")).toMatch(/talk to two people/i);
  });
});

describe("after you've seen someone", () => {
  it("counts a conversation you had (even unsaved) as visited, so Nex moves on", () => {
    const talked = (personaId: string, i: number): ConversationRecord => ({ id: `t${i}`, personaId, startedAt: i, messages: [{ id: `u${i}`, role: "user", content: "hi", createdAt: i }] });
    const base = idea({ conversations: [convo("buddies", 1), convo("mentor", 3)], personasVisited: ["buddies", "mentor"] });
    const done = { ...base, research: [markConcluded({ ...createSession(base), status: "complete" }, true)] };
    expect(recommendNext(done).primary.id).toBe("domain_expert");
    // You talked to Dr Iyer but left without saving what changed: she still counts.
    const afterIyer = { ...done, conversations: [...done.conversations, talked("domain_expert", 9)] };
    expect(visitedPersonaIds(afterIyer).has("domain_expert")).toBe(true);
    expect(recommendNext(afterIyer).primary.id).toBe("end_user");
  });
});
