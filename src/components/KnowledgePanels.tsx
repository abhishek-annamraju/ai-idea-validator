"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Inline } from "@/components/ChatBits";
import { ProvenanceTag } from "@/components/atoms";
import { getPersona } from "@/lib/personas";
import { caseHighlights } from "@/lib/conversation/table";
import { isInvestigatorId, specIdOf } from "@/lib/investigators";
import { useIdeaStore } from "@/lib/store";
import { DIMENSIONS, type DimensionKey, type Idea } from "@/lib/types";
import { token } from "@/lib/palette";

function personaName(id?: string): string | null {
  if (!id) return null;
  if (isInvestigatorId(id)) return useIdeaStore.getState().investigators[specIdOf(id)]?.who.name || "Your investigator";
  return getPersona(id)?.name ?? null;
}

const DIM_LABEL: Record<string, string> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.key, d.label]),
);

const PAGE = 15;
type Polarity = "all" | "supporting" | "contradictory";

/**
 * Every evidence point, newest first, in a box of its own: filter by the part of
 * the idea it's about (or by supporting / contradicting) and page through it,
 * rather than one endless list.
 */
export function EvidenceLedger({
  idea,
  dimension = null,
  onDimension,
}: {
  idea: Idea;
  dimension?: DimensionKey | null;
  onDimension?: (key: DimensionKey | null) => void;
}) {
  const [own, setOwn] = useState<DimensionKey | null>(null);
  const dim = onDimension ? dimension : own;
  const setDim = onDimension ?? setOwn;
  const [polarity, setPolarity] = useState<Polarity>("all");
  const [limit, setLimit] = useState(PAGE);
  const box = useRef<HTMLDivElement>(null);
  // A new filter starts from the top, one page in.
  useEffect(() => {
    setLimit(PAGE);
    box.current?.scrollTo({ top: 0 });
  }, [dim, polarity]);

  const all = useMemo(() => [...idea.evidence].reverse(), [idea.evidence]);
  const byDim = dim ? all.filter((e) => e.dimension === dim) : all;
  const items = polarity === "all" ? byDim : byDim.filter((e) => e.polarity === polarity);
  const shown = items.slice(0, limit);
  const counts = DIMENSIONS.map((d) => ({ ...d, n: all.filter((e) => e.dimension === d.key).length })).filter(
    (d) => d.n > 0 || d.key === dim,
  );

  return (
    <div id="ledger" className="card scroll-mt-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="label-eyebrow">Evidence ledger</p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
            Every conclusion, traceable
          </h2>
        </div>
        {all.length > 0 && (
          <p className="text-xs text-navy/55">
            {items.length === all.length ? `${all.length} points` : `${items.length} of ${all.length} points`}
          </p>
        )}
      </div>
      {all.length === 0 ? (
        <p className="mt-4 text-navy/60">
          No evidence gathered yet. Evidence appears here as you investigate —
          each point tagged with where it came from and whether it supports or
          contradicts the idea.
        </p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by part of the idea">
            <FilterChip on={!dim} onClick={() => setDim(null)}>
              All ({all.length})
            </FilterChip>
            {counts.map((d) => (
              <FilterChip key={d.key} on={dim === d.key} onClick={() => setDim(dim === d.key ? null : d.key)} dot={token(d.token).base}>
                {d.label} ({d.n})
              </FilterChip>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1 text-xs" role="group" aria-label="Filter by what it does to the idea">
            {(["all", "supporting", "contradictory"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={polarity === p}
                onClick={() => setPolarity(p)}
                className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                  polarity === p ? "bg-ink text-paper" : "text-navy/60 hover:bg-stone/50"
                }`}
              >
                {p === "all" ? "Everything" : p === "supporting" ? "+ Supporting" : "− Contradicting"}
              </button>
            ))}
          </div>

          <div
            ref={box}
            className="scroll-slim mt-3 max-h-[60dvh] min-h-[8rem] overflow-y-auto rounded-2xl border border-stone/60 bg-warmbg/30 p-2 sm:p-3"
          >
            {items.length === 0 ? (
              <p className="p-4 text-center text-sm italic text-navy/55">
                No evidence {dim ? `on ${DIM_LABEL[dim]} ` : ""}
                {polarity === "all" ? "yet" : `that's ${polarity}`}.
              </p>
            ) : (
              <ul className="space-y-2">
                {shown.map((e) => {
                  const t = token(
                    e.polarity === "supporting" ? "moss" : e.polarity === "contradictory" ? "coral" : "stone",
                  );
                  const who = personaName(e.personaId);
                  return (
                    <li
                      key={e.id}
                      className="rounded-xl border border-stone/70 bg-paper p-3.5"
                      style={{ borderLeftWidth: 3, borderLeftColor: t.base }}
                    >
                      <p className="text-[15px] leading-snug text-ink/90">{e.statement}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-navy/55">
                        <ProvenanceTag kind={e.provenance} />
                        <span
                          className="chip"
                          style={{ backgroundColor: t.soft, color: t.ink }}
                        >
                          {e.polarity}
                        </span>
                        {e.dimension && !dim && (
                          <button type="button" onClick={() => setDim(e.dimension!)} className="hover:text-ink hover:underline">
                            · {DIM_LABEL[e.dimension]}
                          </button>
                        )}
                        {who && <span>· via {who}</span>}
                        {e.source?.url && (
                          <a
                            href={e.source.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="text-teal underline decoration-teal/40 hover:decoration-teal"
                          >
                            {e.source.title || "source"}
                          </a>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {items.length > shown.length && (
              <button
                type="button"
                onClick={() => setLimit((n) => n + PAGE)}
                className="btn-ghost mt-2 w-full justify-center !py-1.5 text-sm"
              >
                Show {Math.min(PAGE, items.length - shown.length)} more ({items.length - shown.length} left)
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function FilterChip({ on, onClick, dot, children }: { on: boolean; onClick: () => void; dot?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
        on ? "border-ink bg-ink text-paper" : "border-stone bg-paper text-navy/70 hover:border-navy/30"
      }`}
    >
      {dot && <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: dot }} />}
      {children}
      {on && dot && <span aria-hidden>×</span>}
    </button>
  );
}

/** A list that scrolls inside its own card once it's long, with a fade at the bottom. */
function Scroller({ children, className = "max-h-72" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="relative">
      <div className={`scroll-slim overflow-y-auto pb-3 pr-1 ${className}`}>{children}</div>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-gradient-to-t from-paper to-transparent" />
    </div>
  );
}

export function OpenQuestions({ idea }: { idea: Idea }) {
  const openUnknowns = idea.unknowns.filter((u) => !u.resolved);
  const resolved = idea.unknowns.filter((u) => u.resolved);
  const openAssumptions = idea.assumptions.filter((a) => !a.tested);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card flex flex-col p-6">
        <div className="mb-2 flex items-center gap-2">
          <p className="label-eyebrow">Assumptions · {openAssumptions.length}</p>
          <ProvenanceTag kind="assumption" />
        </div>
        {openAssumptions.length === 0 ? (
          <p className="text-sm text-navy/60">None surfaced yet.</p>
        ) : (
          <Scroller>
            <ul className="space-y-2 text-sm text-ink/85">
              {openAssumptions.map((a) => (
                <li key={a.id} className="flex gap-2">
                  <span className="text-amber" aria-hidden>•</span>
                  <span>
                    <Inline text={a.statement} />
                  </span>
                </li>
              ))}
            </ul>
          </Scroller>
        )}
      </div>

      <div className="card flex flex-col p-6">
        <div className="mb-2 flex items-center gap-2">
          <p className="label-eyebrow">Open unknowns · {openUnknowns.length}</p>
          <ProvenanceTag kind="unknown" />
        </div>
        {openUnknowns.length === 0 ? (
          <p className="text-sm text-navy/60">Nothing open — impressive, or suspicious.</p>
        ) : (
          <Scroller>
            <ul className="space-y-2 text-sm text-ink/85">
              {openUnknowns.map((u) => (
                <li key={u.id} className="flex gap-2">
                  <span className="text-navy/45" aria-hidden>?</span>
                  <span>
                    <Inline text={u.question} />
                  </span>
                </li>
              ))}
            </ul>
          </Scroller>
        )}
        {resolved.length > 0 && (
          <p className="mt-3 border-t border-stone/70 pt-3 text-xs text-moss">
            {resolved.length} unknown{resolved.length > 1 ? "s" : ""} addressed so far.
          </p>
        )}
      </div>

      {idea.risks.length > 0 && (
        <div className="card p-6 md:col-span-2">
          <p className="label-eyebrow mb-2">Risks &amp; contradictions · {idea.risks.length}</p>
          <Scroller className="max-h-80">
            <ul className="grid gap-2 sm:grid-cols-2">
              {idea.risks.map((r) => {
                const t = token(r.severity === "high" ? "coral" : r.severity === "medium" ? "amber" : "stone");
                return (
                  <li
                    key={r.id}
                    className="rounded-xl p-3 text-sm text-ink/85"
                    style={{ backgroundColor: t.soft }}
                  >
                    <span className="font-medium" style={{ color: t.ink }}>
                      {r.severity} risk:
                    </span>{" "}
                    {r.statement}
                  </li>
                );
              })}
            </ul>
          </Scroller>
        </div>
      )}
    </div>
  );
}

/** Your pitch, as it has evolved through business-case discussions (newest first). */
export function PitchCard({ idea }: { idea: Idea }) {
  const history = idea.pitchHistory ?? [];
  if (!history.length) return null;
  const latest = history[history.length - 1];
  const earlier = history.slice(0, -1).reverse();
  const bc = [...idea.conversations].reverse().find((c) => c.endedAt && c.result?.businessCase)?.result?.businessCase;
  const hl = bc ? caseHighlights(bc) : null;
  const founder = [...idea.conversations].reverse().find((c) => c.endedAt && c.result?.founderSnapshot)?.result?.founderSnapshot;
  return (
    <div className="card overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/scenes/investor-team.webp" alt="Arjun, Leela, Daniel and Clara at the Beach House" className="h-28 w-full object-cover object-[50%_35%] sm:h-36" />
      <div className="p-6">
        <p className="label-eyebrow">✍️ Your pitch</p>
        <p className="mt-1 font-display text-xl font-semibold leading-snug text-ink">&ldquo;{latest.text}&rdquo;</p>
        <p className="mt-1 text-xs text-navy/55">
          Your original idea: <span className="italic">&ldquo;{idea.rawInput.length > 140 ? `${idea.rawInput.slice(0, 139).trim()}…` : idea.rawInput}&rdquo;</span>
        </p>
        {hl?.customer && (
          <p className="mt-2 text-sm text-ink/80">
            <span className="font-semibold text-navy/60">Target customer: </span>
            {hl.customer}
          </p>
        )}
        {hl && (
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            {[
              ["Key assumption", hl.assumption],
              ["Biggest risk", hl.risk],
              ["Next experiment", hl.experiment],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="rounded-xl bg-warmbg/70 p-3">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">{k}</dt>
                  <dd className="mt-0.5 text-ink/85">{v}</dd>
                </div>
              ))}
          </dl>
        )}
        {founder?.nextExperiment && (
          <div className="mt-3 rounded-xl border border-indigo/25 bg-indigo-soft/40 p-3 text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-deep">🌃 Next founder experiment · Arin &amp; Nia</p>
            <p className="mt-0.5 text-ink/85">{founder.nextExperiment}</p>
          </div>
        )}
        {earlier.length > 0 && (
          <details className="group mt-3">
            <summary className="cursor-pointer list-none text-sm font-medium text-teal hover:underline">
              How it evolved ({history.length} versions) <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <ol className="mt-2 space-y-1.5 border-l-2 border-teal/30 pl-3 text-sm text-navy/70">
              {earlier.map((p, i) => (
                <li key={p.createdAt + i}>
                  <span className="text-xs font-semibold text-navy/45">v{earlier.length - i}</span> {p.text}
                </li>
              ))}
            </ol>
          </details>
        )}
        <Link href={`/idea/${idea.id}/talk/investors`} className="btn-ghost mt-4 !py-1.5 text-sm">
          🌅 Keep working on it with the Investor Team →
        </Link>
      </div>
    </div>
  );
}
