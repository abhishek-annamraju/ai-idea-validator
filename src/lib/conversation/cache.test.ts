import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";

const completeJSON = vi.fn();
const completeText = vi.fn();
vi.mock("../ai/claude", () => ({
  completeJSON: (o: unknown) => completeJSON(o),
  completeText: (o: unknown) => completeText(o),
  conversationModel: () => "conv-model",
  claudeAvailable: () => true,
}));

import { runLive } from "./live";
import { withDirection } from "./live";
import type { ChatMessage } from "../types";

const idea = {
  mode: "venture" as const,
  pitch: "An RFP drafting assistant",
  headline: "RFP helper",
  understanding: "",
  problem: "RFPs take ages",
  solution: "Drafts them",
  users: "Procurement teams",
  domain: "procurement",
  openUnknowns: [],
  openAssumptions: [],
};

/** Everything up to (and including) the cache mark: what Claude can serve from cache next time. */
function cachedPrefix(messages: Anthropic.MessageParam[]): string {
  const out: unknown[] = [];
  for (const m of messages) {
    if (typeof m.content === "string") {
      out.push({ role: m.role, text: m.content });
      continue;
    }
    for (const b of m.content) {
      out.push({ role: m.role, text: "text" in b ? b.text : "" });
      if ("cache_control" in b && b.cache_control) return JSON.stringify(out);
    }
  }
  return JSON.stringify(out);
}

describe("chats are cache-friendly", () => {
  it("puts the turn's direction after the cache mark, never in the system prompt", () => {
    const msgs = withDirection([{ role: "user", content: "hi" }], "[Stage direction: Maya answers.]");
    expect(msgs[0].content).toEqual([
      { type: "text", text: "hi", cache_control: { type: "ephemeral" } },
      { type: "text", text: "[Stage direction: Maya answers.]" },
    ]);
  });

  it("the buddies: same system prompt every turn, and each turn's history is a prefix of the next", async () => {
    completeJSON.mockReset().mockResolvedValue({ lines: [{ speaker: "kai", text: "Ha, love it.", emotion: "laugh" }] });
    const history: ChatMessage[] = [];
    const say = (content: string) => history.push({ id: `u${history.length}`, role: "user", content, createdAt: 0 });
    const hear = (content: string) => history.push({ id: `p${history.length}`, role: "persona", speaker: "kai", content, createdAt: 0 });

    await runLive({ action: "open", personaId: "buddies", idea, messages: [] });
    hear("Hey! Love the idea.");
    say("Do you think procurement teams would pay?");
    await runLive({ action: "reply", personaId: "buddies", idea, messages: [...history] });
    hear("Maybe, if it saves real hours.");
    say("What would convince you?");
    await runLive({ action: "reply", personaId: "buddies", idea, messages: [...history] });
    hear("Real numbers from one pilot.");
    say("Gotta go meet Remy!");
    await runLive({ action: "farewell", personaId: "buddies", idea, messages: [...history] });

    const calls = completeJSON.mock.calls.map((c) => c[0] as { system: string; messages: Anthropic.MessageParam[]; model: string });
    expect(new Set(calls.map((c) => c.system)).size).toBe(1); // stable → cacheable
    expect(calls.every((c) => c.model === "conv-model")).toBe(true);
    expect(calls[1].system).not.toMatch(/Stage direction: the user is heading off/);
    // Turn n's cached history is a prefix of turn n+1's.
    for (let i = 1; i < calls.length - 1; i++) {
      const now = cachedPrefix(calls[i].messages).slice(0, -1);
      const next = cachedPrefix(calls[i + 1].messages);
      expect(next.startsWith(now)).toBe(true);
    }
    // The goodbye direction arrives after the conversation.
    const last = calls[calls.length - 1].messages.at(-1)!;
    expect(JSON.stringify(last.content)).toMatch(/heading off/);
  });

  it("Remy (a solo stage) is the same", async () => {
    completeJSON.mockReset().mockResolvedValue({ lines: [{ text: "Tell me more.", emotion: "listen" }], referTo: "", stoppingPoint: false });
    const history: ChatMessage[] = [{ id: "p0", role: "persona", speaker: "remy", content: "Welcome.", createdAt: 0 }];
    history.push({ id: "u1", role: "user", content: "Is the safety piece the real risk?", createdAt: 0 });
    await runLive({ action: "reply", personaId: "mentor", idea, messages: [...history] });
    history.push({ id: "p2", role: "persona", speaker: "remy", content: "Could be.", createdAt: 0 });
    history.push({ id: "u3", role: "user", content: "How do I test it?", createdAt: 0 });
    await runLive({ action: "reply", personaId: "mentor", idea, messages: [...history] });
    const calls = completeJSON.mock.calls.map((c) => c[0] as { system: string; messages: Anthropic.MessageParam[]; model: string });
    expect(calls[0].system).toBe(calls[1].system);
    expect(calls[1].model).toBe("conv-model");
    expect(cachedPrefix(calls[1].messages).startsWith(cachedPrefix(calls[0].messages).slice(0, -1))).toBe(true);
  });
});
