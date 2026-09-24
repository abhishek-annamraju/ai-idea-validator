import { beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";

const create = vi.fn();
vi.mock("../ai/claude", () => ({
  claude: () => ({ messages: { create } }),
  claudeAvailable: () => true,
  claudeModel: () => "claude-haiku-4-5",
  researchModel: () => "claude-sonnet-5",
  searchModel: () => "claude-haiku-4-5",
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
    // Searches run on the search model (Haiku: no effort or thinking settings, which it rejects), with the basic
    // web search; the write-up is what runs on the research model.
    expect(create.mock.calls[0][0].model).toBe("claude-haiku-4-5");
    expect(create.mock.calls[0][0].output_config).toBeUndefined();
    expect(create.mock.calls[0][0].thinking).toBeUndefined();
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

  it("runs a scan layer by the playbook: people's sites for the people layer, with the research question first", async () => {
    create.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: "Nothing." }] });
    const scan = { ...mission, step: 0 };
    await liveMissionSearch(context, scan, [], "people", ["RFP software", "RFP software"]);
    const req = create.mock.calls[0][0];
    expect(req.tools[0].max_uses).toBe(3);
    expect(req.tools[0].allowed_domains).toEqual(expect.arrayContaining(["reddit.com", "linkedin.com", "quora.com"]));
    // The playbook comes first in the (cached) system prompt.
    expect(req.system[0].text).toMatch(/^RESEARCH WEB SEARCH PLAYBOOK/);
    expect(req.system[0].cache_control).toEqual({ type: "ephemeral" });
    const prompt = req.messages[0].content as string;
    expect(prompt).toMatch(/THIS SEARCH — Where people talk/);
    expect(prompt).toMatch(/Find the conversation/);
    expect(prompt).toMatch(/QUESTION, WHY, CURRENT BELIEF, UNKNOWN, WHAT WOULD CHANGE/);
    expect(prompt).toMatch(/CONTRADICTIONS, SURPRISES, GAPS/);
    // Searches already run aren't repeated.
    expect(prompt.match(/- RFP software/g)).toHaveLength(1);
  });

  it("searches the open web for the other layers, and for missions after the scan", async () => {
    create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: "Nothing." }] });
    const scan = { ...mission, step: 0 };
    await liveMissionSearch(context, scan, [], "discovery");
    expect(create.mock.calls[0][0].tools[0].allowed_domains).toBeUndefined();
    await liveMissionSearch(context, scan, [], "contradiction");
    expect(create.mock.calls[1][0].messages[0].content).toMatch(/DISPROVE/);
    await liveMissionSearch(context, mission, [], "evidence");
    expect(create.mock.calls[2][0].tools[0].allowed_domains).toBeUndefined();
    // Aarini's mission searches her own ecosystem (money and competitors).
    expect(create.mock.calls[2][0].messages[0].content).toMatch(/BUSINESS, MARKET AND COMPETITORS/);
  });

  it("goes lighter on a hobby idea", async () => {
    create.mockResolvedValueOnce({ stop_reason: "end_turn", content: [{ type: "text", text: "Nothing." }] });
    await liveMissionSearch({ ...context, idea: { ...context.idea, mode: "hobby" } }, mission, [], "evidence");
    expect(create.mock.calls[0][0].tools[0].max_uses).toBe(2);
  });
});
