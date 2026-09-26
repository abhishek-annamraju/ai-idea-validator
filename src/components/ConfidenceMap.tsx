import { EvidencePill, Legend } from "@/components/atoms";
import { computeConfidence } from "@/lib/evidenceEngine";
import { DIMENSIONS, type DimensionKey, type Idea } from "@/lib/types";
import { token } from "@/lib/palette";

/**
 * The Evidence / Confidence Map. Deliberately NOT a single "82% viable" score.
 * It shows qualitative states per dimension and an Evidence Confidence metric
 * that is explicitly distinguished from probability of business success.
 */
export function ConfidenceMap({ idea, onPick }: { idea: Idea; onPick?: (key: DimensionKey) => void }) {
  const conf = computeConfidence(idea);

  return (
    <div className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="label-eyebrow">Everything Detailed</p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
            How solid each part is
          </h2>
        </div>
        <div className="text-right">
          <div className="font-mono text-3xl font-semibold text-indigo">
            {conf.score}
            <span className="text-lg">%</span>
          </div>
          <p className="text-xs text-navy/60">Evidence confidence</p>
        </div>
      </div>

      <p className="mt-2 max-w-prose text-sm text-navy/70">
        Based on {conf.evidencePoints} evidence point
        {conf.evidencePoints === 1 ? "" : "s"} across {conf.dimensionsTouched} of{" "}
        {DIMENSIONS.length} dimensions.{" "}
        <span className="font-medium text-ink">
          This is how well-evidenced our beliefs are — not a probability of
          success.
        </span>
      </p>

      <div className="mt-3 flex flex-wrap gap-3 text-xs">
        <span className="chip bg-moss-soft text-moss">+ {conf.supporting} supporting</span>
        <span className="chip bg-coral-soft text-coral">− {conf.contradictory} contradictory</span>
        <span className="chip bg-stone text-navy/70">? {conf.unknownCount} unknowns</span>
      </div>

      {onPick && <p className="mt-4 text-xs text-navy/50">Tap a part to see the evidence behind it.</p>}
      <div className={`${onPick ? "mt-2 space-y-0.5" : "mt-5 space-y-2.5"}`}>
        {DIMENSIONS.map((d) => {
          const rec = idea.dimensions[d.key];
          const t = token(d.token);
          const row = (
            <>
              <span
                aria-hidden
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: t.base }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{d.label}</p>
                {rec.note && (
                  <p className="truncate text-xs text-navy/55">{rec.note}</p>
                )}
              </div>
              <EvidencePill state={rec.state} count={rec.evidenceCount} />
            </>
          );
          return onPick ? (
            <button
              key={d.key}
              type="button"
              onClick={() => onPick(d.key)}
              title={`See the evidence for ${d.label}`}
              className="group -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-warmbg focus-visible:bg-warmbg"
            >
              {row}
              <span aria-hidden className="text-navy/30 transition-transform group-hover:translate-x-0.5 group-hover:text-navy/60">
                →
              </span>
            </button>
          ) : (
            <div key={d.key} className="flex items-center gap-3">
              {row}
            </div>
          );
        })}
      </div>

      <div className="mt-5 border-t border-stone/70 pt-4">
        <Legend />
      </div>
    </div>
  );
}
