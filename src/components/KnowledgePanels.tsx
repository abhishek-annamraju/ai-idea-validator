import { Inline } from "@/components/ChatBits";
import { ProvenanceTag } from "@/components/atoms";
import { getPersona } from "@/lib/personas";
import { DIMENSIONS, type Idea } from "@/lib/types";
import { token } from "@/lib/palette";

function personaName(id?: string): string | null {
  if (!id) return null;
  return getPersona(id)?.name ?? null;
}

const DIM_LABEL: Record<string, string> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.key, d.label]),
);

export function EvidenceLedger({ idea }: { idea: Idea }) {
  const items = [...idea.evidence].reverse();
  return (
    <div className="card p-6">
      <p className="label-eyebrow">Evidence ledger</p>
      <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
        Every conclusion, traceable
      </h2>
      {items.length === 0 ? (
        <p className="mt-4 text-navy/60">
          No evidence gathered yet. Evidence appears here as you investigate —
          each point tagged with where it came from and whether it supports or
          contradicts the idea.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((e) => {
            const t = token(
              e.polarity === "supporting" ? "moss" : e.polarity === "contradictory" ? "coral" : "stone",
            );
            const who = personaName(e.personaId);
            return (
              <li
                key={e.id}
                className="rounded-xl border border-stone/70 p-4"
                style={{ borderLeftWidth: 3, borderLeftColor: t.base }}
              >
                <p className="text-ink/90">{e.statement}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-navy/55">
                  <ProvenanceTag kind={e.provenance} />
                  <span
                    className="chip"
                    style={{ backgroundColor: t.soft, color: t.ink }}
                  >
                    {e.polarity}
                  </span>
                  {e.dimension && <span>· {DIM_LABEL[e.dimension]}</span>}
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
    </div>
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
