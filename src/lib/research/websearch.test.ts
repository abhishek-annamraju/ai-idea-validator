import { afterEach, describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { describeSearchError, supportsEffort, webResearchFlag, webSearchTool } from "./webSearch";

describe("web research configuration", () => {
  const original = process.env.ENABLE_WEB_RESEARCH;
  afterEach(() => {
    if (original === undefined) delete process.env.ENABLE_WEB_RESEARCH;
    else process.env.ENABLE_WEB_RESEARCH = original;
  });

  it("accepts the usual ways of saying 'on'", () => {
    for (const v of ["1", " 1", "1 ", "true", "TRUE", "yes", "on", '"1"']) {
      process.env.ENABLE_WEB_RESEARCH = v;
      expect(webResearchFlag()).toBe(true);
    }
    for (const v of ["", "0", "false", "no"]) {
      process.env.ENABLE_WEB_RESEARCH = v;
      expect(webResearchFlag()).toBe(false);
    }
  });

  it("uses the web search tool version the model supports", () => {
    expect((webSearchTool("claude-sonnet-5", 3) as { type: string }).type).toBe("web_search_20260209");
    expect((webSearchTool("claude-opus-5", 3) as { type: string }).type).toBe("web_search_20260209");
    expect((webSearchTool("claude-haiku-4-5", 3) as { type: string }).type).toBe("web_search_20250305");
    expect(supportsEffort("claude-haiku-4-5")).toBe(false);
    expect(supportsEffort("claude-sonnet-5")).toBe(true);
  });

  it("describes failures in plain words", () => {
    expect(describeSearchError(new Anthropic.APIConnectionTimeoutError())).toMatch(/timed out/);
    expect(describeSearchError(new Error("x"))).toMatch(/failed/);
  });
});
