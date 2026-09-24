import { NextRequest, NextResponse } from "next/server";
import { claude, claudeAvailable, claudeModel, conversationModel, researchModel, searchModel } from "@/lib/ai/claude";
import { describeSearchError, supportsEffort, webResearchFlag, webSearchTool } from "@/lib/research/webSearch";
import { recordClaude } from "@/lib/usage/record";
import { withUsage } from "@/lib/usage/context";
import { databaseConfig } from "@/lib/auth/dbEnv";
import { authSecret } from "@/lib/auth/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Is live web research actually working here? Open /api/research/check to see
 * the configuration, or /api/research/check?run=1 to run one small, fixed web
 * search (no user data) and get the exact result or error back. Never returns
 * the key itself.
 */
export function GET(req: NextRequest) {
  return withUsage(req, "diagnostics", () => check(req));
}

async function check(req: NextRequest) {
  // The test search runs on the search model, like the triplets' searches.
  const model = searchModel();
  const config = {
    anthropicApiKey: claudeAvailable() ? "set" : "missing",
    enableWebResearch: webResearchFlag() ? "on" : `off (ENABLE_WEB_RESEARCH is ${process.env.ENABLE_WEB_RESEARCH === undefined ? "not set" : "set but not 1/true"})`,
    model: claudeModel(),
    conversationModel: conversationModel(),
    searchModel: model,
    researchModel: researchModel(),
    webSearchTool: (webSearchTool(model, 1) as { type: string }).type,
    // For login and usage stats: which variable the database connection comes from (never its value).
    database: databaseConfig() ? `connected via ${databaseConfig()!.from}` : "not configured",
    authSecret: authSecret() ? "set" : "missing (32+ characters needed)",
  };
  if (req.nextUrl.searchParams.get("run") !== "1") {
    return NextResponse.json({ ...config, hint: "Add ?run=1 to run one small test search." });
  }
  const client = claude();
  if (!client || !webResearchFlag()) {
    return NextResponse.json({ ...config, test: { ok: false, error: "Web research isn't configured, so no test was run." } });
  }
  const started = Date.now();
  try {
    const res = await client.messages.create(
      {
        model,
        max_tokens: 1500,
        tools: [webSearchTool(model, 1)],
        messages: [{ role: "user", content: "Use web search once to find the current version of Node.js LTS, and answer in one sentence with a citation." }],
        ...(supportsEffort(model) ? { output_config: { effort: "low" as const } } : {}),
      },
      { timeout: 50_000, maxRetries: 0 },
    );
    await recordClaude(res, model);
    let searches = 0;
    let citations = 0;
    const toolErrors: string[] = [];
    for (const b of res.content) {
      if (b.type === "server_tool_use" && b.name === "web_search") searches++;
      if (b.type === "web_search_tool_result" && !Array.isArray(b.content)) toolErrors.push((b.content as { error_code?: string }).error_code ?? "error");
      if (b.type === "text") citations += (b.citations ?? []).length;
    }
    const ok = searches > 0 && citations > 0 && !toolErrors.length;
    return NextResponse.json({
      ...config,
      test: {
        ok,
        seconds: Math.round((Date.now() - started) / 100) / 10,
        stopReason: res.stop_reason,
        searches,
        citations,
        toolErrors,
        note: ok
          ? "Web search works. If missions still come back empty, they're likely hitting the 60s time limit: check your host's function logs for '[research] web search failed'."
          : searches === 0
            ? "The model didn't search. Web search may need to be enabled for your organization by an admin in the Claude Console, or this model may not support it."
            : "The search ran but returned errors or no citations.",
      },
    });
  } catch (err) {
    return NextResponse.json({ ...config, test: { ok: false, seconds: Math.round((Date.now() - started) / 100) / 10, error: describeSearchError(err) } });
  }
}
