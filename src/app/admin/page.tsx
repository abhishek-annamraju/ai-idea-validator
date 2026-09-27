"use client";

import { useEffect, useState } from "react";
import type { Group, Range, UsageReport } from "@/lib/usage/report";
import type { FeedbackEntry } from "@/lib/feedback";

/**
 * Hidden admin page (not linked anywhere; admins only): what the app spends on
 * models, by user, login session, idea, the person you talked to, agent, model
 * and conversation / research session. Token counts are exact (from each
 * response); dollar amounts are estimates from list prices.
 */

const RANGES: { id: Range; label: string }[] = [
  { id: "24h", label: "24 hours" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "all", label: "All time" },
];

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number, partial = false) => `${partial ? "≥ " : ""}$${n < 1 ? n.toFixed(3) : n.toFixed(2)}`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "—");

export default function AdminPage() {
  const [range, setRange] = useState<Range>("7d");
  const [data, setData] = useState<UsageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [relogin, setRelogin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    fetch(`/api/admin/usage?range=${range}`)
      .then(async (r) => {
        if (!r.ok) {
          const body = (await r.json().catch(() => ({}))) as { error?: string; relogin?: boolean };
          if (live) setRelogin(Boolean(body.relogin));
          throw new Error(r.status === 404 ? "Not found." : body.error ?? `Couldn't load usage (${r.status}).`);
        }
        return (await r.json()) as UsageReport;
      })
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [range]);

  const t = data?.totals;
  return (
    <main className="min-h-dvh bg-warmbg">
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="label-eyebrow">Admin</p>
            <h1 className="font-display text-3xl font-semibold text-ink">Token usage</h1>
            <p className="mt-1 text-sm text-navy/60">Exact token counts from every model call; dollars are estimates from list prices.</p>
          </div>
          <div role="tablist" aria-label="Time range" className="flex rounded-full border border-stone bg-paper p-1">
            {RANGES.map((r) => (
              <button
                key={r.id}
                role="tab"
                aria-selected={range === r.id}
                onClick={() => setRange(r.id)}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${range === r.id ? "bg-indigo text-white" : "text-navy/70 hover:text-ink"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="card mt-6 flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-[#8A3B2E]">
            <p>{error}</p>
            {relogin && (
              <button
                onClick={async () => {
                  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
                  window.location.assign("/login?next=%2Fadmin");
                }}
                className="btn-primary"
              >
                Log in again
              </button>
            )}
          </div>
        )}
        {!error && !data && <p className="mt-6 text-sm text-navy/60">Loading…</p>}

        {t && data && (
          <div className={`mt-6 space-y-6 transition-opacity ${loading ? "opacity-60" : ""}`}>
            <section aria-label="Totals" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Est. cost" value={usd(t.cost, t.costPartial)} strong />
              <Stat label="Model calls" value={num(t.calls)} />
              <Stat label="Input tokens" value={num(t.inputTokens)} />
              <Stat label="Output tokens" value={num(t.outputTokens)} />
              <Stat label="Cache read / write" value={`${num(t.cacheReadTokens)} / ${num(t.cacheWriteTokens)}`} />
              <Stat label="Web searches" value={num(t.webSearches)} sub={t.audioSeconds ? `${num(t.audioSeconds)}s audio` : undefined} />
            </section>
            {t.calls === 0 ? (
              <p className="card p-5 text-sm text-navy/65">No model calls in this period yet. Usage is recorded as people use the app (it needs a database and live keys).</p>
            ) : (
              <>
                <Table title="By user" rows={data.byUser} />
                <Table title="By login session" rows={data.byLoginSession} showWhen />
                <Table title="By idea" rows={data.byIdea} />
                <Table title="By person you talked to" rows={data.byPersona} />
                <div className="grid gap-6 lg:grid-cols-2">
                  <Table title="By agent" rows={data.byAgent} compact />
                  <Table title="By agent · voice" rows={data.bySpeaker} compact />
                </div>
                <Table title="By conversation / research session" rows={data.bySession} showWhen />
                <Table title="By model" rows={data.byModel} hideModels />
                <Recent rows={data.recent} />
              </>
            )}
          </div>
        )}

        <Feedback />
      </div>
    </main>
  );
}

const FACES = ["😞", "😕", "😐", "🙂", "🤩"];

/** What people said after each finished discussion, newest first. */
function Feedback() {
  const [rows, setRows] = useState<FeedbackEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/admin/feedback")
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? "Not found." : `Couldn't load feedback (${r.status}).`);
        return ((await r.json()) as { feedback: FeedbackEntry[] }).feedback;
      })
      .then(setRows)
      .catch((e: Error) => setError(e.message));
  }, []);
  const avg = rows?.length ? rows.reduce((a, r) => a + r.rating, 0) / rows.length : null;
  return (
    <section aria-label="Feedback" className="card mt-6 overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
        <h2 className="font-display text-lg font-semibold text-ink">Feedback after discussions</h2>
        <p className="text-xs text-navy/55">{rows ? `${rows.length} response${rows.length === 1 ? "" : "s"}${avg ? ` · average ${avg.toFixed(1)} / 5` : ""}` : error ?? "Loading…"}</p>
      </div>
      {rows && rows.length > 0 ? (
        <div className="scroll-slim mt-3 max-h-[26rem] overflow-auto overscroll-contain">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-paper text-[11px] uppercase tracking-wider text-navy/55">
              <tr>
                <th className="px-3 py-2 font-semibold">When</th>
                <th className="px-3 py-2 font-semibold">Who</th>
                <th className="px-3 py-2 font-semibold">Discussion</th>
                <th className="px-3 py-2 font-semibold">Idea</th>
                <th className="px-3 py-2 font-semibold">Rating</th>
                <th className="px-3 py-2 font-semibold">Comment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-stone/60 align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-navy/60">{new Date(r.at).toLocaleString()}</td>
                  <td className="px-3 py-2">{r.guestName ? `${r.guestName} (guest)` : r.username ?? "—"}</td>
                  <td className="px-3 py-2">{r.personaName ?? r.persona}</td>
                  <td className="max-w-[12rem] truncate px-3 py-2" title={r.ideaTitle ?? ""}>
                    {r.ideaTitle ?? "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2" title={`${r.rating} / 5`}>
                    {FACES[r.rating - 1]} {r.rating}
                  </td>
                  <td className="max-w-[22rem] whitespace-pre-wrap px-3 py-2 text-ink/80">{r.comment ?? <span className="text-navy/40">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-5 pb-4 pt-2 text-sm text-navy/60">{rows ? "No feedback yet." : ""}</p>
      )}
    </section>
  );
}

function Stat({ label, value, sub, strong = false }: { label: string; value: string; sub?: string; strong?: boolean }) {
  return (
    <div className={`card p-4 ${strong ? "bg-indigo-soft/60" : ""}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/55">{label}</p>
      <p className={`mt-1 font-display ${strong ? "text-2xl" : "text-xl"} font-semibold text-ink`}>{value}</p>
      {sub && <p className="text-xs text-navy/55">{sub}</p>}
    </div>
  );
}

/** "haiku-4-5 ×7 · sonnet-5 ×2", with each model's estimated cost on hover. */
function Models({ models }: { models: Group["models"] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {models.map((m) => (
        <span
          key={m.model}
          title={`${m.model}: ${m.calls} call${m.calls === 1 ? "" : "s"}${m.cost === null ? " (no price known)" : `, ≈ ${usd(m.cost)}`}`}
          className="chip whitespace-nowrap bg-warmbg !px-2 !py-0.5 text-[11px] text-navy/75"
        >
          {m.model.replace(/^claude-/, "").replace(/^gpt-/, "gpt ")} ×{m.calls}
        </span>
      ))}
    </span>
  );
}

function Table({
  title,
  rows,
  showWhen = false,
  compact = false,
  hideModels = false,
}: {
  title: string;
  rows: Group[];
  showWhen?: boolean;
  compact?: boolean;
  hideModels?: boolean;
}) {
  return (
    <section className="card overflow-hidden">
      <h2 className="flex items-baseline justify-between gap-3 border-b border-stone/70 px-4 py-3 font-display text-lg font-semibold text-ink">
        {title}
        {rows.length > 0 && <span className="font-sans text-xs font-normal text-navy/50">{rows.length} {rows.length === 1 ? "row" : "rows"}</span>}
      </h2>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-navy/55">Nothing yet.</p>
      ) : (
        <div className="scroll-slim max-h-[26rem] overflow-auto overscroll-contain">
          <table className={`w-full ${hideModels ? "min-w-[640px]" : "min-w-[800px]"} text-sm`}>
            <thead className="sticky top-0 z-10 bg-[#F4F0E8] text-left text-[11px] uppercase tracking-wider text-navy/55 shadow-[0_1px_0_rgba(0,0,0,0.06)]">
              <tr>
                <th className="px-4 py-2 font-semibold">Name</th>
                {!hideModels && <th className="px-3 py-2 font-semibold">Models</th>}
                <th className="px-3 py-2 text-right font-semibold">Calls</th>
                <th className="px-3 py-2 text-right font-semibold">Input</th>
                <th className="px-3 py-2 text-right font-semibold">Output</th>
                {!compact && <th className="px-3 py-2 text-right font-semibold">Cache read</th>}
                {!compact && <th className="px-3 py-2 text-right font-semibold">Searches</th>}
                <th className="px-3 py-2 text-right font-semibold">Est. $</th>
                {showWhen && <th className="px-4 py-2 font-semibold">When</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone/60">
              {rows.map((g) => (
                <tr key={g.key} className="align-top">
                  <td className="max-w-[18rem] px-4 py-2">
                    <p className="truncate font-medium text-ink" title={g.label}>
                      {g.label}
                    </p>
                    {g.detail && g.detail !== g.label && <p className="truncate text-xs text-navy/50">{g.detail}</p>}
                  </td>
                  {!hideModels && (
                    <td className="px-3 py-2">
                      <Models models={g.models} />
                    </td>
                  )}
                  <td className="px-3 py-2 text-right tabular-nums">{num(g.calls)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(g.inputTokens)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(g.outputTokens)}</td>
                  {!compact && <td className="px-3 py-2 text-right tabular-nums">{num(g.cacheReadTokens)}</td>}
                  {!compact && <td className="px-3 py-2 text-right tabular-nums">{num(g.webSearches)}</td>}
                  <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">{usd(g.cost, g.costPartial)}</td>
                  {showWhen && <td className="whitespace-nowrap px-4 py-2 text-xs text-navy/60">{when(g.first)} → {when(g.last)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Recent({ rows }: { rows: UsageReport["recent"] }) {
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-stone/70 px-4 py-3 font-display text-lg font-semibold text-ink">Most recent calls</h2>
      <div className="scroll-slim max-h-[26rem] overflow-auto overscroll-contain">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="sticky top-0 z-10 bg-[#F4F0E8] text-left text-[11px] uppercase tracking-wider text-navy/55 shadow-[0_1px_0_rgba(0,0,0,0.06)]">
            <tr>
              <th className="px-4 py-2 font-semibold">When</th>
              <th className="px-3 py-2 font-semibold">User</th>
              <th className="px-3 py-2 font-semibold">Idea</th>
              <th className="px-3 py-2 font-semibold">Who / agent</th>
              <th className="px-3 py-2 font-semibold">Model</th>
              <th className="px-3 py-2 text-right font-semibold">In / out</th>
              <th className="px-3 py-2 text-right font-semibold">Est. $</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone/60">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap px-4 py-2 text-xs text-navy/60">{when(r.at)}</td>
                <td className="px-3 py-2">{r.username ?? "—"}</td>
                <td className="max-w-[14rem] truncate px-3 py-2" title={r.ideaTitle ?? ""}>
                  {r.ideaTitle ?? "—"}
                </td>
                <td className="px-3 py-2">
                  {r.persona ?? "—"} <span className="text-xs text-navy/50">· {r.agent}{r.speaker ? ` · ${r.speaker}` : ""}</span>
                </td>
                <td className="px-3 py-2 text-xs">{r.model}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                  {num(r.inputTokens)} / {num(r.outputTokens)}
                  {r.webSearches ? <span className="text-xs text-navy/50"> · {r.webSearches} 🔎</span> : null}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.cost === null ? "—" : usd(r.cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
