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

  it("uses the basic web search by default, and dynamic filtering only when asked", () => {
    const type = (m: string) => (webSearchTool(m, 3) as { type: string }).type;
    const before = process.env.ANTHROPIC_WEB_SEARCH_TOOL;
    try {
      delete process.env.ANTHROPIC_WEB_SEARCH_TOOL;
      expect(type("claude-sonnet-5")).toBe("web_search_20250305");
      expect(type("claude-opus-5")).toBe("web_search_20250305");
      process.env.ANTHROPIC_WEB_SEARCH_TOOL = "dynamic";
      expect(type("claude-sonnet-5")).toBe("web_search_20260209");
      expect(type("claude-opus-5")).toBe("web_search_20260209");
      expect(type("claude-haiku-4-5")).toBe("web_search_20250305");
    } finally {
      if (before === undefined) delete process.env.ANTHROPIC_WEB_SEARCH_TOOL;
      else process.env.ANTHROPIC_WEB_SEARCH_TOOL = before;
    }
    expect(supportsEffort("claude-haiku-4-5")).toBe(false);
    expect(supportsEffort("claude-sonnet-5")).toBe(true);
  });

  it("can stick to a list of sites", () => {
    expect(webSearchTool("claude-sonnet-5", 3, { allowedDomains: ["reddit.com", "linkedin.com"] })).toMatchObject({ allowed_domains: ["reddit.com", "linkedin.com"] });
    expect(webSearchTool("claude-sonnet-5", 3)).not.toHaveProperty("allowed_domains");
  });

  it("describes failures in plain words", () => {
    expect(describeSearchError(new Anthropic.APIConnectionTimeoutError())).toMatch(/timed out/);
    expect(describeSearchError(new Error("x"))).toMatch(/failed/);
  });
});
