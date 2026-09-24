import type Anthropic from "@anthropic-ai/sdk";
import { claude, claudeAvailable, claudeModel } from "../ai/claude";
import type { Source } from "../types";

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

export function researchEnabled(): boolean {
  return claudeAvailable() && process.env.ENABLE_WEB_RESEARCH === "1";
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
    { type: "web_search_20260209", name: "web_search", max_uses: depth === "deep" ? 5 : 2 },
  ];
  try {
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: query }];
    let res = await c.messages.create({ model: claudeModel(), max_tokens: 4000, system: SYSTEM, tools, messages });
    // Long server-tool turns can pause; resume a couple of times.
    for (let i = 0; i < 2 && res.stop_reason === "pause_turn"; i++) {
      messages.push({ role: "assistant", content: res.content });
      res = await c.messages.create({ model: claudeModel(), max_tokens: 4000, system: SYSTEM, tools, messages });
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
