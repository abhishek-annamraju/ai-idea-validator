import Anthropic from "@anthropic-ai/sdk";
import { claude, claudeAvailable, researchModel } from "../ai/claude";
import type { Source } from "../types";
import { recordClaude } from "../usage/record";

/**
 * ResearchEngine. Performs web research ONLY when a real capability is
 * configured (ANTHROPIC_API_KEY + ENABLE_WEB_RESEARCH). It returns real
 * citations or nothing — it never fabricates sources, statistics or
 * competitors. When unavailable, callers must show the honest "unknown" state.
 */

export interface ResearchResult {
  available: boolean;
  query: string;
  summary: string;
  sources: Source[];
  notice?: string;
}

/** ENABLE_WEB_RESEARCH is on for "1", "true", "yes" or "on" (spaces and quotes ignored). */
export function webResearchFlag(): boolean {
  return /^["']?\s*(1|true|yes|on)\s*["']?$/i.test(process.env.ENABLE_WEB_RESEARCH ?? "");
}

export function researchEnabled(): boolean {
  return claudeAvailable() && webResearchFlag();
}

/**
 * The web search tool. The basic version by default: it returns search results
 * straight to the model, which cites them, and the research only counts cited,
 * quoted sources. The "dynamic filtering" version (ANTHROPIC_WEB_SEARCH_TOOL=
 * dynamic, on models that support it) has Claude filter results with code
 * first, which is slower and tends to come back without citations.
 */
export function webSearchTool(model: string, maxUses: number, opts: { allowedDomains?: readonly string[] } = {}): Anthropic.ToolUnion {
  const dynamic = /^dynamic$/i.test(process.env.ANTHROPIC_WEB_SEARCH_TOOL?.trim() ?? "") && /(opus-4-[6-9]|opus-5|sonnet-4-6|sonnet-5|fable|mythos)/.test(model);
  // Only search these sites (subdomains included), e.g. where people talk rather than where companies sell.
  const only = opts.allowedDomains?.length ? { allowed_domains: [...opts.allowedDomains] } : {};
  return dynamic
    ? { type: "web_search_20260209", name: "web_search", max_uses: maxUses, ...only }
    : { type: "web_search_20250305", name: "web_search", max_uses: maxUses, ...only };
}

export { supportsEffort } from "../ai/claude";

/** A failed web search call, in plain words (for the board and the logs; never contains user text). */
export function describeSearchError(err: unknown): string {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "the web search took too long and timed out";
  if (err instanceof Anthropic.AuthenticationError) return "the API key was rejected";
  if (err instanceof Anthropic.PermissionDeniedError) return `web search isn't allowed for this API key (${err.message.slice(0, 160)})`;
  if (err instanceof Anthropic.RateLimitError) return "the API rate limit was hit";
  if (err instanceof Anthropic.BadRequestError) return `the request was rejected: ${err.message.slice(0, 200)}`;
  if (err instanceof Anthropic.APIConnectionError) return "the web search couldn't connect";
  if (err instanceof Anthropic.APIError) return `the API returned an error (${err.status ?? "?"})`;
  return "the web search failed unexpectedly";
}

const SYSTEM =
  "You are a careful research assistant. Use web search to find real, current evidence. Only state facts you can cite. If you cannot find evidence, say so plainly. Never fabricate sources or numbers. Keep the summary to a few sentences.";

export async function runResearch(query: string, depth: "quick" | "deep"): Promise<ResearchResult> {
  const c = claude();
  if (!researchEnabled() || !c) {
    return {
      available: false,
      query,
      summary: "",
      sources: [],
      notice:
        "Live web research is not configured, so I won't guess. These questions stay marked Unknown until real evidence is gathered.",
    };
  }

  const tools: Anthropic.ToolUnion[] = [
    webSearchTool(researchModel(), depth === "deep" ? 5 : 2),
  ];
  try {
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: query }];
    let res = await c.messages.create({ model: researchModel(), max_tokens: 4000, system: SYSTEM, tools, messages });
    await recordClaude(res, researchModel());
    // Long server-tool turns can pause; resume a couple of times.
    for (let i = 0; i < 2 && res.stop_reason === "pause_turn"; i++) {
      messages.push({ role: "assistant", content: res.content });
      res = await c.messages.create({ model: researchModel(), max_tokens: 4000, system: SYSTEM, tools, messages });
      await recordClaude(res, researchModel());
    }
    if (res.stop_reason === "refusal") {
      return unavailable(query, "The research request was declined; nothing has been assumed.");
    }
    return parseResearch(query, res);
  } catch {
    return unavailable(query, "Research could not be completed; nothing has been assumed.");
  }
}

function unavailable(query: string, notice: string): ResearchResult {
  return { available: true, query, summary: "", sources: [], notice };
}

function parseResearch(query: string, res: Anthropic.Message): ResearchResult {
  const summaryParts: string[] = [];
  const sourcesMap = new Map<string, Source>();

  for (const block of res.content) {
    if (block.type === "text") {
      summaryParts.push(block.text);
      for (const cite of block.citations ?? []) {
        if (cite.type === "web_search_result_location") {
          sourcesMap.set(cite.url, { title: cite.title || cite.url, url: cite.url });
        }
      }
    } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
      // Search errors arrive as an object, not a list — skipped by the guard above.
      for (const r of block.content) sourcesMap.set(r.url, { title: r.title || r.url, url: r.url });
    }
  }

  const sources = [...sourcesMap.values()].slice(0, 8);
  return {
    available: true,
    query,
    summary: summaryParts.join("\n").trim(),
    sources,
    notice: sources.length === 0 ? "No citable sources were found for this query." : undefined,
  };
}
