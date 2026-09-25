"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Inline } from "@/components/ChatBits";
import { ProvenanceTag } from "@/components/atoms";
import { getPersona } from "@/lib/personas";
import { DIMENSIONS, type DimensionKey, type Idea } from "@/lib/types";
import { token } from "@/lib/palette";

function personaName(id?: string): string | null {
  if (!id) return null;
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

export function OpenQuestions({ idea }: { idea: Idea }) {
  const openUnknowns = idea.unknowns.filter((u) => !u.resolved);
  const resolved = idea.unknowns.filter((u) => u.resolved);
  const openAssumptions = idea.assumptions.filter((a) => !a.tested);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card p-6">
        <div className="mb-2 flex items-center gap-2">
          <p className="label-eyebrow">Assumptions</p>
          <ProvenanceTag kind="assumption" />
        </div>
        {openAssumptions.length === 0 ? (
          <p className="text-sm text-navy/60">None surfaced yet.</p>
        ) : (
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
        )}
      </div>

      <div className="card p-6">
        <div className="mb-2 flex items-center gap-2">
          <p className="label-eyebrow">Open unknowns</p>
          <ProvenanceTag kind="unknown" />
        </div>
        {openUnknowns.length === 0 ? (
          <p className="text-sm text-navy/60">Nothing open — impressive, or suspicious.</p>
        ) : (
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
        )}
        {resolved.length > 0 && (
          <p className="mt-3 border-t border-stone/70 pt-3 text-xs text-moss">
            {resolved.length} unknown{resolved.length > 1 ? "s" : ""} addressed so far.
          </p>
        )}
      </div>

      {idea.risks.length > 0 && (
        <div className="card p-6 md:col-span-2">
          <p className="label-eyebrow mb-2">Risks &amp; contradictions</p>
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
        </div>
      )}
    </div>
  );
}
