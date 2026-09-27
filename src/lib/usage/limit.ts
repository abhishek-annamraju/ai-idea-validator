import { NextResponse } from "next/server";
import { databaseUrl, db } from "../auth/db";
import type { UsageContext } from "./context";
import { estimateCost } from "./prices";
import { usageTable } from "./record";

/**
 * The trial: each person (an account or a guest) can spend up to
 * TRIAL_LIMIT_USD on models, estimated from list prices. The number is never
 * shown to them; once it's reached, the AI routes answer "your trial usage is
 * reached" instead. The owner's own "user" account has no limit, and an admin
 * can raise anyone's limit from /admin.
 */
export const TRIAL_LIMIT_USD = 5;
export const UNLIMITED_USERNAMES = ["user"];
export const TRIAL_MESSAGE = "Your trial usage has been reached. Thanks for investigating with us!";
/** Sent with every refusal, so the app can show the notice wherever it happens. */
export const TRIAL_HEADER = "x-ei-trial";

/** Spend is re-checked at most this often per person (it only goes up, so a slightly stale figure is fine). */
const FRESH_MS = 30_000;
const cache = new Map<number, { at: number; spent: number }>();

const SPEND = `coalesce(sum(input_tokens), 0)::bigint as i, coalesce(sum(output_tokens), 0)::bigint as o,
  coalesce(sum(cache_read_tokens), 0)::bigint as cr, coalesce(sum(cache_write_tokens), 0)::bigint as cw,
  coalesce(sum(web_searches), 0)::bigint as ws, coalesce(sum(audio_seconds), 0)::float as au`;

/** One model's share of a person's spend, from a row of SPEND sums. */
function rowCost(r: Record<string, unknown>): number {
  return (
    estimateCost(String(r.model), {
      inputTokens: Number(r.i),
      outputTokens: Number(r.o),
      cacheReadTokens: Number(r.cr),
      cacheWriteTokens: Number(r.cw),
      webSearches: Number(r.ws),
      audioSeconds: Number(r.au),
    }) ?? 0
  );
}

/** A person's estimated spend so far, in US$ (all time). */
export async function spentBy(userId: number): Promise<number> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.spent;
  const q = await usageTable();
  const rows = await q(`select model, ${SPEND} from usage_events where user_id = $1 group by model`, [userId]);
  const spent = rows.reduce((sum, r) => sum + rowCost(r), 0);
  cache.set(userId, { at: Date.now(), spent });
  return spent;
}

/** A person's limit in US$: what an admin set for them, else the default trial. */
export async function limitFor(userId: number): Promise<number> {
  const q = await db();
  const [r] = await q("select usage_limit_usd from app_users where id = $1", [userId]);
  return r?.usage_limit_usd == null ? TRIAL_LIMIT_USD : Number(r.usage_limit_usd);
}

export const MAX_LIMIT_USD = 10_000;

/** Raise (or lower) someone's limit; null puts them back on the default trial. */
export async function setUsageLimit(userId: number, usd: number | null): Promise<boolean> {
  const value = usd == null ? null : Math.round(Math.min(MAX_LIMIT_USD, Math.max(0, usd)) * 100) / 100;
  const q = await db();
  const rows = await q("update app_users set usage_limit_usd = $2 where id = $1 returning id", [userId, value]);
  return rows.length > 0;
}

export interface PersonUsage {
  userId: number;
  username: string;
  guestName: string | null;
  role: string;
  /** Estimated US$ spent, all time. */
  spent: number;
  /** Their limit in US$; null means no limit (the owner's account). */
  limit: number | null;
  /** An admin set this limit (rather than the default trial). */
  custom: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

/** Everyone with an account (and every guest), with what they've spent and their limit: for /admin. */
export async function peopleUsage(): Promise<PersonUsage[]> {
  await usageTable();
  const q = await db();
  const [users, rows] = await Promise.all([
    q("select id, username, guest_name, role, usage_limit_usd, created_at, last_login_at from app_users"),
    q(`select user_id, model, ${SPEND} from usage_events where user_id is not null group by user_id, model`),
  ]);
  const spent = new Map<number, number>();
  for (const r of rows) spent.set(Number(r.user_id), (spent.get(Number(r.user_id)) ?? 0) + rowCost(r));
  return users
    .map((u) => {
      const username = String(u.username);
      const unlimited = UNLIMITED_USERNAMES.includes(username);
      return {
        userId: Number(u.id),
        username,
        guestName: typeof u.guest_name === "string" && u.guest_name ? u.guest_name : null,
        role: String(u.role),
        spent: spent.get(Number(u.id)) ?? 0,
        limit: unlimited ? null : u.usage_limit_usd == null ? TRIAL_LIMIT_USD : Number(u.usage_limit_usd),
        custom: !unlimited && u.usage_limit_usd != null,
        createdAt: new Date(u.created_at as string).toISOString(),
        lastLoginAt: u.last_login_at ? new Date(u.last_login_at as string).toISOString() : null,
      };
    })
    .sort((a, b) => b.spent - a.spent || a.username.localeCompare(b.username));
}

/** Has this person used up their trial? (Never for the owner, or without a database or a login.) */
export async function trialUsedUp(ctx: Pick<UsageContext, "userId" | "username">, limit?: number): Promise<boolean> {
  if (!databaseUrl() || !ctx.userId) return false;
  if (ctx.username && UNLIMITED_USERNAMES.includes(ctx.username)) return false;
  try {
    const [spent, max] = await Promise.all([spentBy(ctx.userId), limit ?? limitFor(ctx.userId)]);
    return spent >= max;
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
