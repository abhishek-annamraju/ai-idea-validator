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

const API = "https://api.anthropic.com/v1/messages";

export function researchEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY) && process.env.ENABLE_WEB_RESEARCH === "1";
}

export async function runResearch(query: string, depth: "quick" | "deep"): Promise<ResearchResult> {
  if (!researchEnabled()) {
    return {
      available: false,
      query,
      summary: "",
      sources: [],
      notice:
        "Live web research is not configured, so I won't guess. These questions stay marked Unknown until real evidence is gathered.",
    };
  }

  const maxUses = depth === "deep" ? 5 : 2;
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY as string,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5",
        max_tokens: 1200,
        tools: [{ type: "web_search_20250305", name: "web_search", max_uses: maxUses }],
        system:
          "You are a careful research assistant. Use web search to find real, current evidence. Only state facts you can cite. If you cannot find evidence, say so plainly. Never fabricate sources or numbers. Keep the summary to a few sentences.",
        messages: [{ role: "user", content: query }],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      return unavailable(query, "The research service returned an error; nothing has been assumed.");
    }
    const data = (await res.json()) as any;
    return parseResearch(query, data);
  } catch {
    return unavailable(query, "Research could not be completed; nothing has been assumed.");
  }
}

function unavailable(query: string, notice: string): ResearchResult {
  return { available: true, query, summary: "", sources: [], notice };
}

function parseResearch(query: string, data: any): ResearchResult {
  const content: any[] = Array.isArray(data?.content) ? data.content : [];
  const summaryParts: string[] = [];
  const sourcesMap = new Map<string, Source>();

  for (const block of content) {
    if (block?.type === "text" && typeof block.text === "string") {
      summaryParts.push(block.text);
      for (const c of block.citations || []) {
        if (c?.url) {
          sourcesMap.set(c.url, { title: c.title || c.url, url: c.url });
        }
      }
    }
    if (block?.type === "web_search_tool_result") {
      const results = Array.isArray(block.content) ? block.content : [];
      for (const r of results) {
        if (r?.url) sourcesMap.set(r.url, { title: r.title || r.url, url: r.url });
      }
    }
  }

  const sources = [...sourcesMap.values()].slice(0, 8);
  const summary = summaryParts.join("\n").trim();
  return {
    available: true,
    query,
    summary,
    sources,
    notice: sources.length === 0 ? "No citable sources were found for this query." : undefined,
  };
}
