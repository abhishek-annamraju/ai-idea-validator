import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";

const create = vi.fn();
const parse = vi.fn();
vi.mock("@anthropic-ai/sdk", async (orig) => {
  const real = (await orig()) as { default: unknown };
  class Fake {
    messages = { create, parse };
  }
  return { ...real, default: Object.assign(Fake, real.default) };
});

// Usage recording isn't what's under test (and must not touch the shared test database).
vi.mock("../usage/record", () => ({ recordClaude: vi.fn(async () => undefined) }));

describe("which model each call uses", () => {
  const saved = { key: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL, research: process.env.ANTHROPIC_RESEARCH_MODEL, search: process.env.ANTHROPIC_SEARCH_MODEL };
  const restore = (k: string, v: string | undefined) => (v === undefined ? delete process.env[k] : (process.env[k] = v));
  beforeEach(() => {
    vi.resetModules();
    create.mockReset().mockResolvedValue({ model: "x", stop_reason: "end_turn", content: [{ type: "text", text: "hi" }], usage: {} });
    parse.mockReset().mockResolvedValue({ model: "x", stop_reason: "end_turn", parsed_output: { ok: true }, content: [], usage: {} });
    process.env.ANTHROPIC_API_KEY = "test-key";
    delete process.env.ANTHROPIC_MODEL;
    delete process.env.ANTHROPIC_RESEARCH_MODEL;
    delete process.env.ANTHROPIC_SEARCH_MODEL;
  });
  afterEach(() => {
    restore("ANTHROPIC_API_KEY", saved.key);
    restore("ANTHROPIC_MODEL", saved.model);
    restore("ANTHROPIC_RESEARCH_MODEL", saved.research);
    restore("ANTHROPIC_SEARCH_MODEL", saved.search);
  });

  it("chats and small jobs use Haiku 4.5, without `effort` (which it rejects)", async () => {
    const { completeText, completeJSON } = await import("./claude");
    await completeText({ system: "s", messages: [{ role: "user", content: "hi" }], effort: "low" });
    expect(create.mock.calls[0][0].model).toBe("claude-haiku-4-5");
    expect(create.mock.calls[0][0].output_config).toBeUndefined();
    await completeJSON({ system: "s", messages: [{ role: "user", content: "hi" }], schema: z.object({ ok: z.boolean() }), effort: "low" });
    expect(parse.mock.calls[0][0].model).toBe("claude-haiku-4-5");
    expect(parse.mock.calls[0][0].output_config.effort).toBeUndefined();
    expect(parse.mock.calls[0][0].output_config.format).toBeDefined();
  });

  it("background research asks for the research model (Sonnet 5), with effort", async () => {
    const { completeJSON, researchModel } = await import("./claude");
    expect(researchModel()).toBe("claude-sonnet-5");
    await completeJSON({ system: "s", messages: [{ role: "user", content: "hi" }], schema: z.object({ ok: z.boolean() }), effort: "medium", model: researchModel() });
    expect(parse.mock.calls[0][0].model).toBe("claude-sonnet-5");
    expect(parse.mock.calls[0][0].output_config.effort).toBe("medium");
  });

  it("web searches default to Haiku; the write-up stays on the research model", async () => {
    const { searchModel, researchModel } = await import("./claude");
    expect(searchModel()).toBe("claude-haiku-4-5");
    expect(researchModel()).toBe("claude-sonnet-5");
  });

  it("each can be changed in the environment", async () => {
    process.env.ANTHROPIC_MODEL = "claude-sonnet-5";
    process.env.ANTHROPIC_RESEARCH_MODEL = "claude-opus-5";
    process.env.ANTHROPIC_SEARCH_MODEL = "claude-sonnet-5";
    const { claudeModel, researchModel, searchModel } = await import("./claude");
    expect(claudeModel()).toBe("claude-sonnet-5");
    expect(researchModel()).toBe("claude-opus-5");
    expect(searchModel()).toBe("claude-sonnet-5");
  });
});

describe("thinking off, only where the model accepts it", () => {
  it("disables thinking on Sonnet 5 and leaves Haiku and the newest models alone", async () => {
    const { thinkingParam } = await import("./claude");
    expect(thinkingParam("claude-sonnet-5", "off")).toEqual({ thinking: { type: "disabled" } });
    expect(thinkingParam("claude-haiku-4-5-20251001", "off")).toEqual({});
    expect(thinkingParam("claude-opus-5-5", "off")).toEqual({});
    expect(thinkingParam("claude-sonnet-5", undefined)).toEqual({});
  });
});
