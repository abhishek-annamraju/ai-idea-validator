import { db } from "../auth/db";
import { usageTable } from "./record";
import { estimateCost } from "./prices";

/**
 * Token usage, summed by the dimensions /admin shows: user, login session,
 * idea, the person you talked to, agent (and which voice), model, and
 * conversation / research session, plus the most recent calls.
 */

export type Range = "24h" | "7d" | "30d" | "all";

export interface Totals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  webSearches: number;
  audioSeconds: number;
  /** Estimated US$ for the calls whose model price is known. */
  cost: number;
  /** Some calls had no price (unknown model), so `cost` is a lower bound. */
  costPartial: boolean;
  first: string | null;
  last: string | null;
}

export interface Group extends Totals {
  key: string;
  label: string;
  detail?: string;
  /** Which models the calls went to (most expensive first). */
  models: { model: string; calls: number; cost: number | null }[];
}

export interface UsageReport {
  range: Range;
  totals: Totals;
  byUser: Group[];
  byLoginSession: Group[];
  byIdea: Group[];
  byPersona: Group[];
  byAgent: Group[];
  bySpeaker: Group[];
  byModel: Group[];
  bySession: Group[];
  recent: {
    at: string;
    username: string | null;
    ideaTitle: string | null;
    persona: string | null;
    agent: string;
    speaker: string | null;
    model: string;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    webSearches: number;
    cost: number | null;
  }[];
}

const WHERE: Record<Range, string> = {
  "24h": "at >= now() - interval '1 day'",
  "7d": "at >= now() - interval '7 days'",
  "30d": "at >= now() - interval '30 days'",
  all: "true",
};

export function parseRange(v: string | null): Range {
  return v === "24h" || v === "7d" || v === "30d" || v === "all" ? v : "7d";
}

const SUMS = `count(*)::int as calls,
  coalesce(sum(input_tokens), 0)::bigint as input_tokens,
  coalesce(sum(output_tokens), 0)::bigint as output_tokens,
  coalesce(sum(cache_read_tokens), 0)::bigint as cache_read_tokens,
  coalesce(sum(cache_write_tokens), 0)::bigint as cache_write_tokens,
  coalesce(sum(web_searches), 0)::bigint as web_searches,
  coalesce(sum(audio_seconds), 0)::float as audio_seconds,
  min(at) as first, max(at) as last`;

type Raw = Record<string, unknown>;

function empty(): Totals {
  return { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, audioSeconds: 0, cost: 0, costPartial: false, first: null, last: null };
}

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

/** Fold rows (one per dimension value × model) into totals, pricing each model's share. */
function add(t: Totals, r: Raw) {
  const c = {
    inputTokens: Number(r.input_tokens),
    outputTokens: Number(r.output_tokens),
    cacheReadTokens: Number(r.cache_read_tokens),
    cacheWriteTokens: Number(r.cache_write_tokens),
    webSearches: Number(r.web_searches),
    audioSeconds: Number(r.audio_seconds),
  };
  t.calls += Number(r.calls);
  t.inputTokens += c.inputTokens;
  t.outputTokens += c.outputTokens;
  t.cacheReadTokens += c.cacheReadTokens;
  t.cacheWriteTokens += c.cacheWriteTokens;
  t.webSearches += c.webSearches;
  t.audioSeconds += Number(r.audio_seconds);
  const cost = estimateCost(String(r.model), c);
  if (cost === null) t.costPartial = true;
  else t.cost += cost;
  const first = iso(r.first);
  const last = iso(r.last);
  if (first && (!t.first || first < t.first)) t.first = first;
  if (last && (!t.last || last > t.last)) t.last = last;
}

async function grouped(
  range: Range,
  keySql: string,
  label: (r: Raw) => string,
  detail?: (r: Raw) => string | undefined,
  extras = "",
  filter = "true",
): Promise<Group[]> {
  const q = await db();
  const rows = await q(
    `select ${keySql} as key, model, ${SUMS}${extras ? `, ${extras}` : ""}
     from usage_events where ${WHERE[range]} and ${filter}
     group by 1, model`,
  );
  const map = new Map<string, Group>();
  for (const r of rows) {
    const key = String(r.key ?? "—");
    const g = map.get(key) ?? { ...empty(), key, label: label(r), detail: detail?.(r), models: [] };
    add(g, r);
    g.models.push({
      model: String(r.model),
      calls: Number(r.calls),
      cost: estimateCost(String(r.model), {
        inputTokens: Number(r.input_tokens),
        outputTokens: Number(r.output_tokens),
        cacheReadTokens: Number(r.cache_read_tokens),
        cacheWriteTokens: Number(r.cache_write_tokens),
        webSearches: Number(r.web_searches),
        audioSeconds: Number(r.audio_seconds),
      }),
    });
    if (!g.detail && detail) g.detail = detail(r);
    map.set(key, g);
  }
  for (const g of map.values()) g.models.sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1) || b.calls - a.calls);
  return [...map.values()].sort((a, b) => b.cost - a.cost || b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens)).slice(0, 50);
}

const latest = (col: string) => `(array_agg(${col} order by at desc) filter (where ${col} is not null))[1] as ${col}`;

export async function usageReport(range: Range): Promise<UsageReport> {
  const q = await usageTable(); // exists even before the first model call

  const totals = empty();
  for (const r of await q(`select model, ${SUMS} from usage_events where ${WHERE[range]} group by model`)) add(totals, r);

  const [byUser, byLoginSession, byIdea, byPersona, byAgent, bySpeaker, byModel, bySession] = await Promise.all([
    grouped(range, "coalesce(username, '(not logged in)')", (r) => String(r.key)),
    grouped(range, "login_session", (r) => String(r.username ?? "?"), (r) => `session ${String(r.key).slice(0, 8)}`, latest("username"), "login_session is not null"),
    grouped(range, "idea_id", (r) => String(r.idea_title ?? r.key), (r) => String(r.key), latest("idea_title"), "idea_id is not null"),
    grouped(range, "coalesce(persona, '(none)')", (r) => String(r.key)),
    grouped(range, "agent", (r) => String(r.key)),
    grouped(range, "agent || ' · ' || speaker", (r) => String(r.key), undefined, "", "speaker is not null"),
    grouped(range, "model", (r) => String(r.key), (r) => String(r.provider ?? ""), latest("provider")),
    grouped(
      range,
      "session_id",
      (r) => `${r.persona ?? "?"} · ${r.idea_title ?? r.idea_id ?? "?"}`,
      (r) => `${r.username ?? "?"} · ${String(r.key).slice(0, 12)}`,
      [latest("persona"), latest("idea_title"), latest("idea_id"), latest("username")].join(", "),
      "session_id is not null",
    ),
  ]);

  // Guests show by the name they gave: "Priya (guest)".
  const guests = new Map<string, string>();
  try {
    for (const r of await (await db())("select username, guest_name from app_users where guest_name is not null"))
      guests.set(String(r.username), `${String(r.guest_name)} (guest)`);
  } catch {
    /* no accounts table yet: plain usernames */
  }
  const who = (u: unknown) => (typeof u === "string" ? guests.get(u) ?? u : u);
  for (const g of byUser) g.label = String(who(g.label));
  for (const g of byLoginSession) g.label = String(who(g.label));

  const recent = (await q(`select * from usage_events where ${WHERE[range]} order by at desc limit 50`)).map((r) => ({
    at: iso(r.at)!,
    username: (who(r.username) as string) ?? null,
    ideaTitle: (r.idea_title as string) ?? (r.idea_id as string) ?? null,
    persona: (r.persona as string) ?? null,
    agent: String(r.agent),
    speaker: (r.speaker as string) ?? null,
    model: String(r.model),
    inputTokens: Number(r.input_tokens),
    outputTokens: Number(r.output_tokens),
    cacheReadTokens: Number(r.cache_read_tokens),
    webSearches: Number(r.web_searches),
    cost: estimateCost(String(r.model), {
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      cacheReadTokens: Number(r.cache_read_tokens),
      cacheWriteTokens: Number(r.cache_write_tokens),
      webSearches: Number(r.web_searches),
      audioSeconds: Number(r.audio_seconds),
    }),
  }));

  return { range, totals, byUser, byLoginSession, byIdea, byPersona, byAgent, bySpeaker, byModel, bySession, recent };
}
