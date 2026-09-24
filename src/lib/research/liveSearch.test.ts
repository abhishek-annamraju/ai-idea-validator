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
    // Background research runs on the research model, with effort and the newer web search.
    expect(create.mock.calls[0][0].model).toBe("claude-sonnet-5");
    expect(create.mock.calls[0][0].output_config).toEqual({ effort: "low" });
    expect(create.mock.calls[0][0].tools[0].type).toBe("web_search_20260209");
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
});
