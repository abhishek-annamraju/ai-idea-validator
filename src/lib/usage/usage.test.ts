import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { claudeCounts } from "./record";
import { estimateCost } from "./prices";
import { asAgent, currentUsageContext, tagUsage, withUsage } from "./context";
import { signSession } from "../auth/token";

describe("counting a Claude response", () => {
  it("maps usage, cache and web searches", () => {
    expect(
      claudeCounts("claude-sonnet-5", {
        input_tokens: 1200,
        output_tokens: 300,
        cache_read_input_tokens: 5000,
        cache_creation_input_tokens: 800,
        server_tool_use: { web_search_requests: 3 },
      }),
    ).toEqual({ provider: "anthropic", model: "claude-sonnet-5", inputTokens: 1200, outputTokens: 300, cacheReadTokens: 5000, cacheWriteTokens: 800, webSearches: 3 });
    expect(claudeCounts("m", undefined).webSearches).toBe(0);
  });

  it("estimates cost from list prices, and refuses to guess for unknown models", () => {
    const c = { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 0, webSearches: 10 };
    // Sonnet 5: $2 in + $1 out + $0.20 cache read + $0.10 searches
    expect(estimateCost("claude-sonnet-5", c)).toBeCloseTo(3.3, 5);
    expect(estimateCost("claude-opus-5-5", { ...c, cacheReadTokens: 0, webSearches: 0 })).toBeCloseTo(6, 5);
    // Voice transcription: by the minute when OpenAI reports seconds, else by its tokens.
    expect(estimateCost("gpt-transcribe", { ...c, audioSeconds: 120 })).toBeCloseTo(0.012, 6);
    expect(estimateCost("gpt-4o-mini-transcribe", { ...c, audioSeconds: 60 })).toBeCloseTo(0.003, 6);
    expect(estimateCost("gpt-transcribe", { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0 })).toBeCloseTo(7, 5);
    expect(estimateCost("some-unknown-model", c)).toBeNull();
  });
});

describe("usage context", () => {
  const original = process.env.AUTH_SECRET;
  afterEach(() => {
    process.env.AUTH_SECRET = original;
  });

  it("knows the user, login session, idea, session and persona, and each agent narrows it", async () => {
    process.env.AUTH_SECRET = "s".repeat(40);
    const token = await signSession({ uid: 3, u: "maya", role: "member", v: 1, sid: "abc123" }, process.env.AUTH_SECRET);
    const req = new NextRequest("http://localhost/api/research/team", {
      headers: {
        cookie: `ei_session=${token}`,
        "x-ei-idea": "idea_1",
        "x-ei-idea-title": encodeURIComponent("RFP helper"),
        "x-ei-session": "rs_9",
        "x-ei-persona": "bad persona!",
      },
    });
    const seen: unknown[] = [];
    await withUsage(req, "research", async () => {
      tagUsage({ persona: "researcher", agent: "research:search", speaker: "vera" });
      seen.push({ ...currentUsageContext() });
      await asAgent({ speaker: "naya" }, async () => {
        await new Promise((r) => setTimeout(r, 1));
        seen.push({ ...currentUsageContext() });
      });
    });
    expect(seen[0]).toMatchObject({ userId: 3, username: "maya", loginSession: "abc123", ideaId: "idea_1", ideaTitle: "RFP helper", sessionId: "rs_9", persona: "researcher", agent: "research:search", speaker: "vera" });
    expect(seen[1]).toMatchObject({ speaker: "naya", agent: "research:search", username: "maya" });
    expect(currentUsageContext()).toBeUndefined();
  });

  it("ignores a forged session cookie", async () => {
    process.env.AUTH_SECRET = "s".repeat(40);
    const token = await signSession({ uid: 1, u: "founder", role: "admin", v: 1 }, "t".repeat(40));
    const req = new NextRequest("http://localhost/api/converse", { headers: { cookie: `ei_session=${token}` } });
    await withUsage(req, "conversation", async () => {
      expect(currentUsageContext()?.username).toBeUndefined();
    });
  });
});

describe("tagging requests in the browser", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tags the idea on screen, lets a call override it, and keeps headers clean", async () => {
    vi.stubGlobal("location", { pathname: "/idea/idea_7/talk/mentor" });
    const { setUsageTag, usageHeaders } = await import("../usageTags");
    setUsageTag({ ideaId: "idea_7", ideaTitle: "Stock predictor", sessionId: "conv_1", persona: "mentor" });
    expect(usageHeaders()).toEqual({ "x-ei-idea": "idea_7", "x-ei-session": "conv_1", "x-ei-persona": "mentor", "x-ei-idea-title": "Stock%20predictor" });
    // The background runner works on another idea: its own tag wins, the page's session doesn't leak in.
    const other = usageHeaders({ ideaId: "idea_2", sessionId: "rs_4", persona: "researcher" });
    expect(other["x-ei-idea"]).toBe("idea_2");
    expect(other["x-ei-session"]).toBe("rs_4");
    expect(usageHeaders({ ideaId: "has spaces" })["x-ei-idea"]).toBe("idea_7");
  });
});
