import { createIfMissing, databaseUrl, db } from "../auth/db";
import { currentUsageContext, type UsageContext } from "./context";

/**
 * Saves one model call's token counts against its context (who, which idea,
 * which session, which persona, which agent). Never stores prompts or replies.
 * It never breaks the call it's measuring: without a database it does nothing,
 * and failures are logged and dropped.
 */

export interface TokenCounts {
  provider: "anthropic" | "openai";
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  webSearches?: number;
  audioSeconds?: number;
}

let tableReady: Promise<void> | null = null;

/** The usage table, created on first use. */
export async function usageTable() {
  const q = await db();
  tableReady ??= createIfMissing(
    q,
    `
    create table if not exists usage_events (
      id bigserial primary key,
      at timestamptz not null default now(),
      user_id integer,
      username text,
      login_session text,
      idea_id text,
      idea_title text,
      session_id text,
      persona text,
      agent text not null,
      speaker text,
      provider text not null,
      model text not null,
      input_tokens integer not null default 0,
      output_tokens integer not null default 0,
      cache_read_tokens integer not null default 0,
      cache_write_tokens integer not null default 0,
      web_searches integer not null default 0,
      audio_seconds real not null default 0
    )`,
  )
    .then(() => createIfMissing(q, "create index if not exists usage_events_at on usage_events (at)"))
    .then(
    () => undefined,
    (err) => {
      tableReady = null;
      throw err;
    },
  );
  await tableReady;
  return q;
}

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

export async function recordUsage(counts: TokenCounts, ctx: UsageContext | undefined = currentUsageContext()): Promise<void> {
  if (!databaseUrl()) return;
  const c = ctx ?? { agent: "unattributed" };
  try {
    await insert(counts, c);
  } catch (err) {
    // The table went missing (dropped or reset): recreate it and try once more.
    if ((err as { code?: string })?.code === "42P01") {
      tableReady = null;
      try {
        await insert(counts, c);
        return;
      } catch (err2) {
        err = err2;
      }
    }
    console.warn(`[usage] couldn't record usage: ${(err as Error)?.message ?? "unknown error"}`);
  }
}

async function insert(counts: TokenCounts, c: UsageContext) {
  const q = await usageTable();
  await q(
    `insert into usage_events
      (user_id, username, login_session, idea_id, idea_title, session_id, persona, agent, speaker, provider, model,
       input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, web_searches, audio_seconds)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [
      c.userId ?? null,
      c.username ?? null,
      c.loginSession ?? null,
      c.ideaId ?? null,
      c.ideaTitle ?? null,
      c.sessionId ?? null,
      c.persona ?? null,
      c.agent,
      c.speaker ?? null,
      counts.provider,
      counts.model,
      n(counts.inputTokens),
      n(counts.outputTokens),
      n(counts.cacheReadTokens),
      n(counts.cacheWriteTokens),
      n(counts.webSearches),
      typeof counts.audioSeconds === "number" && counts.audioSeconds > 0 ? counts.audioSeconds : 0,
    ],
  );
}

/** A Claude response's usage, as token counts. */
export function claudeCounts(model: string, usage: unknown): TokenCounts {
  const u = (usage ?? {}) as {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
    server_tool_use?: { web_search_requests?: number } | null;
  };
  return {
    provider: "anthropic",
    model,
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    webSearches: u.server_tool_use?.web_search_requests ?? 0,
  };
}

/** Record a Claude response (anything with `model` and `usage`). */
export function recordClaude(res: { model?: string; usage?: unknown } | null | undefined, fallbackModel: string): Promise<void> {
  if (!res) return Promise.resolve();
  return recordUsage(claudeCounts(res.model || fallbackModel, res.usage));
}
