"use client";

import { FeedbackCard, type FeedbackAbout } from "@/components/Feedback";

import { EvidencePill, ProvenanceTag } from "@/components/atoms";
import { EVIDENCE_STATE_META, STRUCTURE_FIELDS, type AssumptionVerdict, type BusinessCase, type FounderSnapshot, type InvestigationResult, type InvestigatorSnapshot } from "@/lib/types";
import { DIMENSIONS } from "@/lib/types";

const DIM_LABEL: Record<string, string> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.key, d.label]),
);

const STRUCTURE_LABEL: Record<string, string> = {
  headline: "Headline",
  understanding: "Understanding",
  problem: "Problem",
  solution: "Solution",
  users: "Who it's for",
};

const VERDICT: Record<AssumptionVerdict, { label: string; className: string }> = {
  holds: { label: "holds up", className: "bg-moss-soft text-[#3F5A2A]" },
  challenged: { label: "challenged", className: "bg-coral-soft text-coral" },
  mixed: { label: "mixed", className: "bg-amber-soft text-[#7A5418]" },
};

/**
 * The signature "That changed something" reveal — a transparent before/after
 * plus exactly what moved. Never claims anything was proven.
 */
export function BeforeAfter({
  result,
  personaName,
  onApply,
  onDiscard,
  discardLabel = "Keep talking",
  eyebrow,
  footnote,
  feedback,
}: {
  result: InvestigationResult;
  personaName: string;
  /** Replaces "After talking with …" (e.g. after research). */
  eyebrow?: string;
  /** Replaces the "what this conversation suggests" note. */
  footnote?: string;
  /** Ask how useful the discussion was (logged for the admin). */
  feedback?: FeedbackAbout;
  onApply: () => void;
  onDiscard: () => void;
  /** What "don't apply" means here ("Keep talking" in the room; something else once you've left). */
  discardLabel?: string;
}) {
  const reframed = STRUCTURE_FIELDS.flatMap((k) => (result.structureUpdate?.[k] ? [[k, result.structureUpdate[k]!] as const] : []));
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-charcoal/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="What changed"
    >
      <div className="max-h-[88dvh] w-full max-w-2xl overflow-y-auto scroll-slim">
        <div className="card animate-risein p-6 sm:p-8">
          <p className="label-eyebrow">{eyebrow ?? `After talking with ${personaName}`}</p>
          <h2 className="mt-1 font-display text-3xl font-semibold text-ink">
            That changed something.
          </h2>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-warmbg/70 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">
                Before
              </p>
              <p className="mt-1 text-ink/80">{result.before || "—"}</p>
            </div>
            <div className="rounded-2xl bg-indigo-soft/60 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-deep">
                After
              </p>
              <p className="mt-1 text-ink/90">{result.after || "—"}</p>
            </div>
          </div>

          {result.businessCase && <BusinessCaseBlock bc={result.businessCase} />}
          {result.founderSnapshot && <FounderSnapshotBlock fs={result.founderSnapshot} />}
          {result.investigatorSnapshot && <InvestigatorSnapshotBlock snap={result.investigatorSnapshot} />}

          {result.changes.length > 0 && (
            <div className="mt-5">
              <p className="label-eyebrow">What changed</p>
              <ul className="mt-2 space-y-1.5 text-sm text-ink/85">
                {result.changes.map((c, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-teal" aria-hidden>→</span>
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {reframed.length > 0 && (
            <div className="mt-5">
              <p className="label-eyebrow">How your idea reads now</p>
              <dl className="mt-2 space-y-2 text-sm">
                {reframed.map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-teal-soft/50 p-3">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">{STRUCTURE_LABEL[k]}</dt>
                    <dd className="mt-0.5 text-ink/90">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {(result.testedAssumptions?.length ?? 0) > 0 && (
            <div className="mt-5">
              <p className="label-eyebrow">Assumptions tested</p>
              <ul className="mt-2 space-y-2 text-sm">
                {result.testedAssumptions!.map((t, i) => (
                  <li key={i} className="rounded-xl border border-stone/70 p-3">
                    <p className="flex flex-wrap items-center gap-2 text-ink/85">
                      <span className={`chip ${VERDICT[t.verdict].className}`}>{VERDICT[t.verdict].label}</span>
                      {t.statement}
                    </p>
                    {t.note && <p className="mt-1 text-xs text-navy/65">{t.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.resolvedUnknowns.length > 0 && (
            <div className="mt-5">
              <Mini title="Questions answered" tone="unknown" items={result.resolvedUnknowns} />
            </div>
          )}

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {result.dimensionUpdates.length > 0 && (
              <div>
                <p className="label-eyebrow">Confidence moved</p>
                <ul className="mt-2 space-y-1.5">
                  {result.dimensionUpdates.map((d, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-ink/80">{DIM_LABEL[d.dimension]}</span>
                      <EvidencePill state={d.state} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="space-y-3">
              {result.newAssumptions.length > 0 && (
                <Mini title="New assumptions" tone="assumption" items={result.newAssumptions} />
              )}
              {result.newUnknowns.length > 0 && (
                <Mini title="New unknowns" tone="unknown" items={result.newUnknowns} />
              )}
              {result.newRisks.length > 0 && (
                <Mini
                  title="New risks"
                  tone="assumption"
                  items={result.newRisks.map((r) => `${r.severity}: ${r.statement}`)}
                />
              )}
            </div>
          </div>

          {result.newEvidence.length > 0 && (
            <div className="mt-5">
              <p className="label-eyebrow">Evidence added</p>
              <ul className="mt-2 space-y-2">
                {result.newEvidence.map((e) => (
                  <li key={e.id} className="rounded-xl border border-stone/70 p-3 text-sm">
                    <p className="text-ink/85">{e.statement}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <ProvenanceTag kind={e.provenance} />
                      <span className="text-navy/55">{e.polarity}</span>
                      {e.source?.url && (
                        <a href={e.source.url} target="_blank" rel="noreferrer noopener" className="text-teal underline">
                          {e.source.title || "source"}
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {feedback && <FeedbackCard about={feedback} />}

          <p className="mt-5 text-xs text-navy/50">
            {footnote ?? "Nothing here is treated as proof — it's what this conversation suggests, honestly labelled. You decide what to believe."}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button onClick={onApply} className="btn-primary">
              Update my idea
            </button>
            <button onClick={onDiscard} className="btn-quiet">
              {discardLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Mini({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "assumption" | "unknown";
  items: string[];
}) {
  return (
    <div>
      <div className="mb-1 flex items-center gap-2">
        <p className="label-eyebrow">{title}</p>
        <ProvenanceTag kind={tone} />
      </div>
      <ul className="space-y-1 text-sm text-ink/85">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2">
            <span className="text-navy/40" aria-hidden>
              {tone === "unknown" ? "?" : "•"}
            </span>
            {it}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The Investor Team's Business Case Snapshot (older results: stronger / weaker / learned). No score, no verdict. */
function BusinessCaseBlock({ bc }: { bc: BusinessCase }) {
  const items = (xs?: string[]) => (xs ?? []).filter(Boolean);
  const block = (title: string, body: string | string[] | undefined, tone = "text-navy/60", wide = false) => {
    const lines = Array.isArray(body) ? items(body) : body ? [body] : [];
    if (!lines.length) return null;
    return (
      <div key={title} className={`rounded-2xl bg-warmbg/70 p-3 ${wide ? "sm:col-span-2" : ""}`}>
        <p className={`text-[11px] font-bold uppercase tracking-wide ${tone}`}>{title}</p>
        {lines.length === 1 && !Array.isArray(body) ? (
          <p className="mt-1 text-sm text-ink/85">{lines[0]}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm text-ink/85">
            {lines.map((x, i) => (
              <li key={i} className="flex gap-1.5">
                <span aria-hidden className="text-navy/35">•</span>
                {x}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };
  const snapshot = Boolean(bc.thesis || bc.keyAssumptions?.length || bc.nextExperiments?.length);
  const market = bc.market
    ? [...items(bc.market.known).map((x) => `Known: ${x}`), ...items(bc.market.estimates).map((x) => `Estimate: ${x}`), ...items(bc.market.unknowns).map((x) => `Unknown: ${x}`)]
    : [];
  const legal = bc.legal ? [...items(bc.legal.constraints).map((x) => `Constraint: ${x}`), ...items(bc.legal.toVerify).map((x) => `To verify: ${x}`)] : [];
  return (
    <section aria-label="Business case snapshot" className="mt-5 rounded-3xl border border-teal/30 bg-teal-soft/30 p-4">
      <p className="label-eyebrow">🌅 Business case snapshot</p>
      {bc.pitch && <p className="mt-1 font-display text-lg font-semibold leading-snug text-ink">&ldquo;{bc.pitch}&rdquo;</p>}
      {snapshot ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {block("Business thesis", bc.thesis && bc.thesis !== bc.pitch ? bc.thesis : undefined, "text-[#276B68]", true)}
          {block("Target customer", bc.targetCustomer, "text-[#8F3B31]")}
          {block("Value proposition", bc.valueProposition, "text-[#8F3B31]")}
          {block("Business model", bc.businessModel, "text-[#3B5744]")}
          {block("Go-to-market", bc.gtm, "text-[#8F3B31]")}
          {block("Market", market, "text-[#276B68]")}
          {block("Economics", bc.economics, "text-[#3B5744]")}
          {block("Competition", bc.competition, "text-[#276B68]")}
          {block("Legal / regulatory", legal, "text-indigo-deep")}
          {block("Key assumptions", bc.keyAssumptions, "text-[#8A6115]")}
          {block("Contradictions", bc.contradictions, "text-coral")}
          {block("Biggest risks", bc.biggestRisks, "text-coral")}
          {block("What we now believe", bc.believe, "text-[#3B5744]")}
          {block("What we don't know", bc.dontKnow, "text-navy/60")}
          {block("Next experiments", bc.nextExperiments, "text-indigo-deep", true)}
        </div>
      ) : (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {block("What got stronger", bc.stronger, "text-[#3E5E48]")}
          {block("What got weaker", bc.weaker, "text-coral")}
          {block("What we learned", bc.learned, "text-indigo-deep")}
          {block("Still unknown", bc.stillUnknown)}
          {block("Biggest assumption", bc.biggestAssumption, "text-[#8A6115]")}
          {block("Biggest risk", bc.biggestRisk, "text-coral")}
          {block("Next thing to test", bc.nextTest, "text-[#3B5744]", true)}
        </div>
      )}
      <p className="mt-2 text-[11px] text-navy/50">No score and no verdict: this is what the case rests on. The decision is yours.</p>
    </section>
  );
}

/** Arin & Nia's Founder Readiness Snapshot. No score, no verdict: what it would take, and one thing to go and do. */
function FounderSnapshotBlock({ fs }: { fs: FounderSnapshot }) {
  const block = (title: string, body: string | string[] | undefined, tone = "text-navy/60", wide = false) => {
    const lines = (Array.isArray(body) ? body : body ? [body] : []).filter(Boolean);
    if (!lines.length) return null;
    return (
      <div key={title} className={`rounded-2xl bg-warmbg/70 p-3 ${wide ? "sm:col-span-2" : ""}`}>
        <p className={`text-[11px] font-bold uppercase tracking-wide ${tone}`}>{title}</p>
        {!Array.isArray(body) ? (
          <p className="mt-1 text-sm text-ink/85">{lines[0]}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm text-ink/85">
            {lines.map((x, i) => (
              <li key={i} className="flex gap-1.5">
                <span aria-hidden className="text-navy/35">•</span>
                {x}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };
  return (
    <section aria-label="Founder readiness snapshot" className="mt-5 rounded-3xl border border-indigo/25 bg-indigo-soft/30 p-4">
      <p className="label-eyebrow">🌃 Founder readiness snapshot</p>
      {fs.thesis && <p className="mt-1 font-display text-lg font-semibold leading-snug text-ink">&ldquo;{fs.thesis}&rdquo;</p>}
      {fs.nextExperiment && (
        <div className="mt-3 rounded-2xl border border-indigo/30 bg-paper p-3 shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-deep">🧪 Next founder experiment</p>
          <p className="mt-1 font-medium text-ink">{fs.nextExperiment}</p>
        </div>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {block("What we'd build", fs.building, "text-indigo-deep")}
        {block("For whom", fs.forWhom, "text-[#8F3B31]")}
        {block("Smallest useful version", fs.smallestVersion, "text-indigo-deep")}
        {block("How we'd build it", fs.howBuild, "text-indigo-deep")}
        {block("How we'd operate it", fs.howOperate, "text-[#8F3B31]")}
        {block("Company setup", fs.companySetup, "text-[#8F3B31]")}
        {block("Team", fs.team, "text-[#3B5744]")}
        {block("Who does what", fs.responsibilities, "text-[#3B5744]")}
        {block("What could break", fs.couldBreak, "text-coral")}
        {block("What we believe (with evidence)", fs.believe, "text-[#3B5744]")}
        {block("What we don't know", fs.dontKnow, "text-navy/60")}
        {block("What would change our minds", fs.changeMind, "text-[#8A6115]")}
        {block("What we need to prove next", fs.proveNext, "text-indigo-deep", true)}
      </div>
      <p className="mt-2 text-[11px] text-navy/50">No score and no verdict. Company, legal and tax points are for Clara or a professional to confirm. Whether to build it is yours to decide.</p>
    </section>
  );
}

/** What an investigator you created leaves you with: only what you asked them for. */
function InvestigatorSnapshotBlock({ snap }: { snap: InvestigatorSnapshot }) {
  return (
    <section aria-label={`${snap.by}'s snapshot`} className="mt-5 rounded-3xl border border-teal/30 bg-teal-soft/30 p-4">
      <p className="label-eyebrow">✨ From {snap.by} · {snap.end}</p>
      {snap.takeaway && <p className="mt-1 font-display text-lg font-semibold leading-snug text-ink">{snap.takeaway}</p>}
      {snap.sections.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {snap.sections.map((sec) => (
            <div key={sec.key} className="rounded-2xl bg-warmbg/70 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#276B68]">{sec.label}</p>
              <ul className="mt-1 space-y-1 text-sm text-ink/85">
                {sec.items.map((x, i) => (
                  <li key={i} className="flex gap-1.5">
                    <span aria-hidden className="text-navy/35">•</span>
                    {x}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {snap.next && (
        <div className="mt-3 rounded-2xl border border-teal/30 bg-paper p-3 shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#276B68]">🧭 Next investigation</p>
          <p className="mt-1 font-medium text-ink">{snap.next}</p>
        </div>
      )}
      <p className="mt-2 text-[11px] text-navy/50">No score and no verdict. The decision is yours.</p>
    </section>
  );
}
