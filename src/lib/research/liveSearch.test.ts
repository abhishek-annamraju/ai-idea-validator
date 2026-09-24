import { beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";

const create = vi.fn();
vi.mock("../ai/claude", () => ({
  claude: () => ({ messages: { create } }),
  claudeAvailable: () => true,
  claudeModel: () => "claude-haiku-4-5",
  researchModel: () => "claude-sonnet-5",
  conversationModel: () => "claude-haiku-4-5",
  supportsEffort: (m: string) => /sonnet-5/.test(m),
  thinkingParam: (m: string, t?: "off") => (t === "off" && /sonnet-5/.test(m) ? { thinking: { type: "disabled" } } : {}),
  completeJSON: vi.fn(),
}));

import { liveMissionSearch } from "./live";
import type { ResearchContext, ResearchMission } from "./types";

const context: ResearchContext = {
  idea: { mode: "venture", headline: "RFP assistant", pitch: "", understanding: "", problem: "RFPs take ages", solution: "Drafts them", users: "Procurement teams", domain: "procurement" },
  whatIKnow: [],
  conversations: [],
  previousResearch: [],
  evidence: [],
  assumptions: [],
  hypotheses: [],
  contradictions: [],
  unknowns: [],
  recentChanges: [],
  history: [],
  userPriorities: [],
};
const mission: ResearchMission = { id: "m1", step: 1, researcherIds: ["business"], title: "Who already solves this", question: "Who already solves this?", why: "", origin: "plan", status: "running", weight: 1 };

describe("the live search worker", () => {
  beforeEach(() => {
    process.env.ENABLE_WEB_RESEARCH = "1";
    create.mockReset();
  });

  it("keeps only cited sources, with their excerpts, and resumes a paused turn", async () => {
    create
      .mockResolvedValueOnce({
        stop_reason: "pause_turn",
        content: [
          { type: "server_tool_use", name: "web_search", input: { query: "RFP drafting tools" } },
          { type: "web_search_tool_result", content: [{ url: "https://a.example", title: "A" }, { url: "https://b.example", title: "B" }] },
        ],
      })
      .mockResolvedValueOnce({
        stop_reason: "end_turn",
        content: [{ type: "text", text: "Tool A drafts RFPs.", citations: [{ type: "web_search_result_location", url: "https://a.example", title: "A", cited_text: "Tool A drafts RFPs in minutes" }] }],
      });
    const out = await liveMissionSearch(context, mission, []);
    expect(create).toHaveBeenCalledTimes(2);
    expect(out?.failed).toBeUndefined();
    expect(out?.sources).toEqual([{ title: "A", url: "https://a.example", quotes: ["Tool A drafts RFPs in minutes"] }]);
    expect(out?.consulted).toEqual(["https://b.example"]);
    expect(out?.queries).toEqual(["RFP drafting tools"]);
    // Its own time budget, no retries (so it can't overrun the route's limit).
    expect(create.mock.calls[0][1]).toMatchObject({ maxRetries: 0 });
    // Background research runs on the research model, low effort, no thinking, and the basic
    // web search (fast, and it cites its results).
    expect(create.mock.calls[0][0].model).toBe("claude-sonnet-5");
    expect(create.mock.calls[0][0].output_config).toEqual({ effort: "low" });
    expect(create.mock.calls[0][0].thinking).toEqual({ type: "disabled" });
    expect(create.mock.calls[0][0].tools[0].type).toBe("web_search_20250305");
    expect(create.mock.calls[0][0].tools[0].max_uses).toBe(3);
  });

  it("says why when the search times out, instead of pretending there's no access", async () => {
    create.mockRejectedValueOnce(new Anthropic.APIConnectionTimeoutError());
    const out = await liveMissionSearch(context, mission, []);
    expect(out?.failed).toMatch(/timed out/);
    expect(out?.sources).toEqual([]);
  });

  it("notices tool errors that come back inside a normal response", async () => {
    create.mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [
        { type: "web_search_tool_result", content: { type: "web_search_tool_result_error", error_code: "unavailable" } },
        { type: "text", text: "I couldn't search." },
      ],
    });
    const out = await liveMissionSearch(context, mission, []);
    expect(out?.failed).toMatch(/unavailable/);
  });

  it("searches only the signal-scan question it was given, where people talk about it", async () => {
    create.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: "Nothing." }] });
    const scan = { ...mission, step: 0 };
    await liveMissionSearch(context, scan, [], ["conversation"]);
    const req = create.mock.calls[0][0];
    expect(req.tools[0].max_uses).toBe(3);
    const prompt = req.messages[0].content as string;
    // Where to hunt, and that it's people talking, not companies selling.
    expect(prompt).toMatch(/Find the conversation/);
    expect(prompt).not.toMatch(/Find the tribe/);
    expect(prompt).toMatch(/Reddit, LinkedIn posts/);
    expect(prompt).toMatch(/the PROBLEM and the field the way people who live it would type it/);
    expect(prompt).not.toMatch(/site:/);
    // It only searches where people talk.
    expect(req.tools[0].allowed_domains).toEqual(expect.arrayContaining(["reddit.com", "linkedin.com", "quora.com"]));
  });

  it("searches the open web for questions that need it, and when a people-only search is retried", async () => {
    create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: "Nothing." }] });
    const scan = { ...mission, step: 0 };
    await liveMissionSearch(context, scan, [], ["signal"]);
    expect(create.mock.calls[0][0].tools[0].allowed_domains).toBeUndefined();
    await liveMissionSearch(context, scan, [], ["conversation"], true);
    expect(create.mock.calls[1][0].tools[0].allowed_domains).toBeUndefined();
    expect(create.mock.calls[1][0].messages[0].content).toMatch(/search the wider web now/);
    // Other missions: open web, as before.
    await liveMissionSearch(context, mission, []);
    expect(create.mock.calls[2][0].tools[0].allowed_domains).toBeUndefined();
  });
});
