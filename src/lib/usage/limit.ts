import { NextResponse } from "next/server";
import { databaseUrl } from "../auth/db";
import type { UsageContext } from "./context";
import { estimateCost } from "./prices";
import { usageTable } from "./record";

/**
 * The trial: each person (an account or a guest) can spend up to
 * TRIAL_LIMIT_USD on models, estimated from list prices. The number is never
 * shown to them; once it's reached, the AI routes answer "your trial usage is
 * reached" instead. The owner's own "user" account has no limit.
 */
export const TRIAL_LIMIT_USD = 5;
export const UNLIMITED_USERNAMES = ["user"];
export const TRIAL_MESSAGE = "Your trial usage has been reached. Thanks for investigating with us!";
/** Sent with every refusal, so the app can show the notice wherever it happens. */
export const TRIAL_HEADER = "x-ei-trial";

/** Spend is re-checked at most this often per person (it only goes up, so a slightly stale figure is fine). */
const FRESH_MS = 30_000;
const cache = new Map<number, { at: number; spent: number }>();

/** A person's estimated spend so far, in US$ (all time). */
export async function spentBy(userId: number): Promise<number> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.spent;
  const q = await usageTable();
  const rows = await q(
    `select model,
       coalesce(sum(input_tokens), 0)::bigint as i, coalesce(sum(output_tokens), 0)::bigint as o,
       coalesce(sum(cache_read_tokens), 0)::bigint as cr, coalesce(sum(cache_write_tokens), 0)::bigint as cw,
       coalesce(sum(web_searches), 0)::bigint as ws
     from usage_events where user_id = $1 group by model`,
    [userId],
  );
  let spent = 0;
  for (const r of rows)
    spent +=
      estimateCost(String(r.model), {
        inputTokens: Number(r.i),
        outputTokens: Number(r.o),
        cacheReadTokens: Number(r.cr),
        cacheWriteTokens: Number(r.cw),
        webSearches: Number(r.ws),
      }) ?? 0;
  cache.set(userId, { at: Date.now(), spent });
  return spent;
}

/** Has this person used up their trial? (Never for the owner, or without a database or a login.) */
export async function trialUsedUp(ctx: Pick<UsageContext, "userId" | "username">, limit = TRIAL_LIMIT_USD): Promise<boolean> {
  if (!databaseUrl() || !ctx.userId) return false;
  if (ctx.username && UNLIMITED_USERNAMES.includes(ctx.username)) return false;
  try {
    return (await spentBy(ctx.userId)) >= limit;
  } catch (err) {
    // Never block people because the check itself failed.
    console.warn(`[usage] trial check failed: ${(err as Error)?.message ?? "unknown error"}`);
    return false;
  }
}

export function trialResponse(): NextResponse {
  return NextResponse.json({ error: TRIAL_MESSAGE, trialLimit: true }, { status: 402, headers: { [TRIAL_HEADER]: "reached" } });
}

/** For tests. */
export function clearTrialCache() {
  cache.clear();
}
