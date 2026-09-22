import { ProvenanceTag } from "@/components/atoms";
import type { IdeaStructure, Provenance } from "@/lib/types";

/**
 * The evolving structured interpretation of an idea. Every block is explicitly
 * labelled with provenance so an AI inference is never shown as a fact.
 */

function Block({
  label,
  provenance,
  value,
  empty,
}: {
  label: string;
  provenance: Provenance;
  value?: string;
  empty: string;
}) {
  const has = value && value.trim().length > 0;
  return (
    <div className="border-t border-stone/70 py-3 first:border-t-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">
          {label}
        </p>
        <ProvenanceTag kind={has ? provenance : "unknown"} />
      </div>
      <p className={has ? "text-ink/85" : "italic text-navy/45"}>
        {has ? value : empty}
      </p>
    </div>
  );
}

export function StructuredIdeaPanel({
  structure,
  assumptions,
  unknowns,
  live,
}: {
  structure: IdeaStructure;
  assumptions: string[];
  unknowns: string[];
  live?: boolean;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-stone/70 bg-warmbg/60 px-5 py-4">
        <div className="flex items-center justify-between">
          <p className="label-eyebrow">💭 Your idea</p>
          {live && (
            <span className="chip bg-indigo-soft text-indigo-deep">
              <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-indigo" />
              structuring live
            </span>
          )}
        </div>
        <h3 className="mt-1 font-display text-xl font-semibold leading-snug text-ink">
          {structure.headline || "…"}
        </h3>
      </div>

      <div className="px-5 py-2">
        <Block
          label="💡 What we understand"
          provenance="ai_inference"
          value={structure.understanding}
          empty="Still listening…"
        />
        <Block
          label="🎯 Problem we think you're addressing"
          provenance="ai_inference"
          value={structure.problem}
          empty="Not clear yet — tell me what's broken today."
        />
        <Block
          label="🛠️ Potential solution"
          provenance="user_statement"
          value={structure.solution}
          empty="What would you actually build or do?"
        />
        <Block
          label="👥 Who it might help"
          provenance="ai_inference"
          value={structure.users}
          empty="Who feels this most?"
        />
        <Block
          label="❤️ Why it matters to you"
          provenance="user_statement"
          value={structure.motivation}
          empty="What made you notice this?"
        />
        {structure.context && (
          <Block
            label="🌍 Context"
            provenance="ai_inference"
            value={structure.context}
            empty=""
          />
        )}
      </div>

      {(assumptions.length > 0 || unknowns.length > 0) && (
        <div className="grid gap-0 border-t border-stone/70 sm:grid-cols-2">
          <div className="border-stone/70 p-5 sm:border-r">
            <div className="mb-2 flex items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">
                ⚠️ Assumptions detected
              </p>
              <ProvenanceTag kind="assumption" />
            </div>
            <ul className="space-y-1.5 text-sm text-ink/85">
              {assumptions.map((a, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-amber" aria-hidden>
                    •
                  </span>
                  {a}
                </li>
              ))}
            </ul>
          </div>
          <div className="p-5">
            <div className="mb-2 flex items-center gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">
                ❓ Unknowns
              </p>
              <ProvenanceTag kind="unknown" />
            </div>
            <ul className="space-y-1.5 text-sm text-ink/85">
              {unknowns.map((q, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-navy/45" aria-hidden>
                    ?
                  </span>
                  {q}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs italic text-navy/50">
              You don&apos;t need to answer these now — they&apos;re exactly what
              Nex helps you investigate, one conversation at a time.
            </p>
          </div>
        </div>
      )}

      {structure.potentialMetrics.length > 0 && (
        <div className="border-t border-stone/70 p-5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-navy/55">
            📊 Potential measures
          </p>
          <div className="flex flex-wrap gap-2">
            {structure.potentialMetrics.map((m) => (
              <span key={m} className="chip bg-teal-soft text-teal">
                {m}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
