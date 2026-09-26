"use client";

import Link from "next/link";
import { useState } from "react";
import { getPersona } from "@/lib/personas";
import { visitedPersonaIds } from "@/lib/recommend";
import {
  KIND_META,
  NEXT_PERSONA_LABEL,
  confidenceOf,
  investigateHref,
  type Claim,
  type Confidence,
  type IdeaModel,
  type Kind,
  type NextPersona,
} from "@/lib/ideaModel";
import { EVIDENCE_STATE_META, type EvidenceItem, type Idea } from "@/lib/types";

/**
 * The Structured tab: the current model of the idea, not the record of how we
 * got there (that's "What I know so far"). Scan it in 30 seconds, open a
 * section to understand, click a confidence to see the evidence behind it.
 */

const KIND_STYLE: Record<Kind, string> = {
  fact: "border-moss/50 bg-moss-soft text-[#3B5744]",
  observation: "border-teal/50 bg-teal-soft text-[#276B68]",
  hypothesis: "border-dashed border-indigo/50 bg-indigo-soft/70 text-indigo-deep",
  assumption: "border-dashed border-amber/60 bg-amber-soft/80 text-[#7A5418]",
  unknown: "border-dotted border-navy/30 bg-stone/40 text-navy/70",
};

const CONFIDENCE: Record<Confidence, { label: string; dots: string; tone: string }> = {
  high: { label: "High confidence", dots: "●●●", tone: "text-[#3B5744]" },
  medium: { label: "Medium confidence", dots: "●●○", tone: "text-[#7A5418]" },
  low: { label: "Low confidence", dots: "●○○", tone: "text-navy/55" },
};

const SECTIONS = [
  ["problem", "Problem"],
  ["people", "People"],
  ["needs", "Needs"],
  ["alternatives", "Alternatives"],
  ["solution", "Solution"],
  ["gaps", "Unknowns"],
  ["next", "Next"],
] as const;

export function StructuredTab({
  idea,
  model: m,
  live,
  updating,
  onRefresh,
}: {
  idea: Idea;
  model: IdeaModel;
  live: boolean;
  updating: boolean;
  onRefresh: () => void;
}) {
  const ev = idea.evidence;
  const evidenceState = EVIDENCE_STATE_META[idea.dimensions.evidence_quality?.state ?? "unknown"];
  const openCount = m.gaps.questions.length + m.gaps.unknowns.length;
  return (
    <div className="space-y-5">
      {/* ——— Idea at a glance: the whole idea in 30 seconds ——— */}
      <section aria-labelledby="glance" className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-stone/70 px-4 py-2.5 sm:px-5">
          <p id="glance" className="label-eyebrow">
            Idea at a glance
          </p>
          <p className="flex items-center gap-2 text-[11px] text-navy/55">
            {updating ? (
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-indigo" /> Updating from the latest evidence…
              </span>
            ) : (
              <span className="hidden sm:inline">{live ? "Built from everything so far" : "Built from what's recorded"} · {ev.length} evidence</span>
            )}
            <button onClick={onRefresh} disabled={updating} className="rounded-full px-1.5 py-0.5 font-semibold text-indigo hover:bg-indigo-soft disabled:opacity-40" aria-label="Refresh the structured model">
              ↻ Refresh
            </button>
          </p>
        </div>
        <dl className="divide-y divide-stone/60">
          <GlanceRow label="Idea" value={m.glance.idea} strong />
          <GlanceRow label="For" value={m.glance.forWhom} />
          <GlanceRow label="Problem" value={m.glance.problem} />
          <GlanceRow label="Solution" value={m.glance.solution} kind={m.solution.proposed.kind} />
        </dl>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-stone/70 bg-warmbg/60 px-4 py-2 text-xs text-navy/70 sm:px-5">
          <Meta label="Severity" value={cap(m.problem.severity)} />
          <Meta label="Evidence" value={`${evidenceState.glyph} ${evidenceState.label.replace(/ evidence$/, "")}`} />
          <Meta label="Personas explored" value={String(visitedPersonaIds(idea).size)} />
          <Meta label="Open unknowns" value={String(openCount)} />
        </div>
        {m.next.length > 0 && (
          <div className="border-t border-stone/70 px-4 py-2.5 sm:px-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-coral">Biggest unknowns</p>
            <ul className="mt-1 space-y-1">
              {m.next.slice(0, 2).map((n) => (
                <li key={n.question} className="flex items-start justify-between gap-3 text-sm text-ink/90">
                  <span>? {n.question}</span>
                  <InvestigateLink ideaId={idea.id} persona={n.persona as NextPersona} question={n.question} compact />
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Section nav */}
      <nav aria-label="Sections" className="sticky top-2 z-20 -mx-1 flex gap-1 overflow-x-auto rounded-full border border-stone bg-paper/90 p-1 shadow-card backdrop-blur [scrollbar-width:none]">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#s-${id}`} className="shrink-0 rounded-full px-3 py-1 text-xs font-medium text-navy/70 hover:bg-stone/60 hover:text-ink">
            {label}
          </a>
        ))}
      </nav>

      {/* ——— Problem ——— */}
      <Section id="problem" title="Problem" meta={<EvidenceCount refs={[...m.problem.core.refs, ...m.problem.pains.flatMap((p) => p.refs)]} evidence={ev} />}>
        <ClaimLine claim={m.problem.core} evidence={ev} big />
        <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <Field label="Who experiences it">
            <Chips items={m.problem.who} />
          </Field>
          <Field label="Frequency · Severity">
            <div className="flex flex-wrap gap-2">
              <Scale options={["rare", "occasional", "frequent", "daily"]} value={m.problem.frequency} />
              <Scale options={["low", "medium", "high", "critical"]} value={m.problem.severity} />
            </div>
          </Field>
          <Field label="Pain">
            <Claims items={m.problem.pains} evidence={ev} />
          </Field>
          <Field label="Consequences">
            <Claims items={m.problem.consequences} evidence={ev} />
          </Field>
          <Field label="Root causes">
            <Claims items={m.problem.rootCauses} evidence={ev} />
          </Field>
        </div>
      </Section>

      {/* ——— People ——— */}
      <Section id="people" title="People" meta={m.people.length ? `${m.people.length} ${m.people.length === 1 ? "person" : "people"}` : undefined}>
        {m.people.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {m.people.map((p) => (
              <PersonCard key={p.name} p={p} evidence={ev} />
            ))}
          </div>
        ) : (
          <Empty>No one specific yet. Meet the customers to put real people here.</Empty>
        )}
      </Section>

      {/* ——— Needs & jobs ——— */}
      <Section id="needs" title="Needs & jobs">
        <Field label="Most important needs">
          {m.needs.top.length ? (
            <ul className="space-y-1">
              {m.needs.top.map((n) => (
                <li key={n.need} className="flex items-start justify-between gap-3 text-sm text-ink/90">
                  <span>{n.need}</span>
                  <span className="shrink-0 text-[11px] text-navy/55" title={`${cap(n.strength)} signal`}>
                    <span className="tracking-tighter text-indigo">{n.strength === "strong" ? "▮▮▮" : n.strength === "moderate" ? "▮▮▯" : "▮▯▯"}</span> {n.strength}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          )}
        </Field>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {(["functional", "emotional", "social"] as const).map((k) => (
            <Field key={k} label={`${cap(k)} jobs`}>
              <Bullets items={m.needs.jobs[k]} />
            </Field>
          ))}
        </div>
        {m.needs.unmet.length > 0 && (
          <div className="mt-3 rounded-xl border border-coral/30 bg-coral-soft/50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A3B2E]">Unmet by today&apos;s alternatives</p>
            <Bullets items={m.needs.unmet} />
          </div>
        )}
      </Section>

      {/* ——— Current alternatives ——— */}
      <Section id="alternatives" title="Current alternatives" meta="What people do today instead">
        {m.alternatives.length ? (
          <>
            <table className="hidden w-full text-left text-sm sm:table">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-navy/50">
                  <th className="py-1 pr-3 font-semibold">Alternative</th>
                  <th className="py-1 pr-3 font-semibold">Who uses it</th>
                  <th className="py-1 pr-3 font-semibold">Why</th>
                  <th className="py-1 font-semibold">What&apos;s missing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone/60 align-top">
                {m.alternatives.map((a) => (
                  <tr key={a.name}>
                    <td className="py-2 pr-3">
                      <span className="font-medium text-ink">{a.name}</span>
                      <span className="ml-1.5 text-[10px] uppercase tracking-wide text-navy/45">{a.kind}</span>
                    </td>
                    <td className="py-2 pr-3 text-ink/80">{a.who || <Dash />}</td>
                    <td className="py-2 pr-3 text-ink/80">{a.why || <Dash />}</td>
                    <td className="py-2 text-ink/80">{a.missing || <Dash />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-stone/60 sm:hidden">
              {m.alternatives.map((a) => (
                <li key={a.name} className="py-2 text-sm">
                  <p className="font-medium text-ink">
                    {a.name} <span className="text-[10px] uppercase tracking-wide text-navy/45">{a.kind}</span>
                  </p>
                  {a.who && <p className="text-ink/75">Who: {a.who}</p>}
                  {a.why && <p className="text-ink/75">Why: {a.why}</p>}
                  {a.missing && <p className="text-ink/75">Missing: {a.missing}</p>}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Empty>Not known yet. The research team can map what people use today.</Empty>
        )}
      </Section>

      {/* ——— Solution ——— */}
      <Section id="solution" title="Solution">
        <ClaimLine claim={m.solution.proposed} evidence={ev} big />
        <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <Field label="Core capabilities">
            <Chips items={m.solution.capabilities} tone="indigo" />
          </Field>
          <Field label="Value proposition">
            <Claims items={m.solution.value} evidence={ev} />
          </Field>
        </div>
        <Field label="Problem → capability" className="mt-3">
          {m.solution.mapping.length ? (
            <ul className="space-y-1 text-sm">
              {m.solution.mapping.map((x) => (
                <li key={x.problem} className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
                  <span className="text-ink/85">{x.problem}</span>
                  <span aria-hidden className="text-navy/40">
                    →
                  </span>
                  {x.capability ? <span className="font-medium text-indigo-deep">{x.capability}</span> : <span className="text-xs font-semibold text-coral">Not addressed</span>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Not mapped yet. Talk it through with the cofounders.</Empty>
          )}
        </Field>
      </Section>

      {/* ——— What we don't know ——— */}
      <Section id="gaps" title="What we don't know" meta={openCount ? `${openCount} open` : undefined}>
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Field label="Contradictions">
            {m.gaps.contradictions.length ? (
              <ul className="space-y-1.5 text-sm text-ink/90">
                {m.gaps.contradictions.map((c) => (
                  <li key={c.text}>
                    <span className="mr-1 text-coral">⇄</span>
                    {c.text}
                    {c.sides.length === 2 && (
                      <span className="mt-0.5 block text-xs text-navy/60">
                        “{c.sides[0]}” vs “{c.sides[1]}”
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>None found yet.</Empty>
            )}
          </Field>
          <Field label="Assumptions">
            <Claims items={m.gaps.assumptions} evidence={ev} />
          </Field>
          <Field label="Unknowns">
            <Bullets items={m.gaps.unknowns} mark="?" />
          </Field>
          <Field label="Open questions">
            <Bullets items={m.gaps.questions} mark="?" />
          </Field>
        </div>
      </Section>

      {/* ——— Next investigation ——— */}
      <Section id="next" title="What should we investigate next?">
        {m.next.length ? (
          <ol className="divide-y divide-stone/60">
            {m.next.map((n, i) => (
              <li key={n.question} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="font-medium text-ink">
                    <span className="mr-1.5 text-navy/40">{i + 1}.</span>
                    {n.question}
                  </p>
                  {n.why && <p className="text-xs text-navy/60">{n.why}</p>}
                </div>
                <InvestigateLink ideaId={idea.id} persona={n.persona as NextPersona} question={n.question} />
              </li>
            ))}
          </ol>
        ) : (
          <Empty>Nothing open right now.</Empty>
        )}
      </Section>

      {/* Legend */}
      <p className="flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-navy/55">
        {(Object.keys(KIND_META) as Kind[]).map((k) => (
          <span key={k} title={KIND_META[k].hint}>
            <KindTag kind={k} />
          </span>
        ))}
        <span className="ml-1">Confidence is counted from the evidence behind each line.</span>
      </p>
    </div>
  );
}

// ——— Pieces ————————————————————————————————————————————————————————————

function GlanceRow({ label, value, kind, strong }: { label: string; value: string; kind?: Kind; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr] items-baseline gap-3 px-4 py-2 sm:grid-cols-[6rem_1fr] sm:px-5">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-navy/50">{label}</dt>
      <dd className={`${strong ? "font-display text-lg font-semibold leading-snug text-ink sm:text-xl" : "text-[15px] text-ink/90"}`}>
        {value ? value.replace(/\*\*/g, "") : <Dash />}
        {kind && value && (
          <span className="ml-2 align-middle">
            <KindTag kind={kind} />
          </span>
        )}
      </dd>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <span>
      {label} <span className="font-semibold text-ink">{value}</span>
    </span>
  );
}

function Section({ id, title, meta, children }: { id: string; title: string; meta?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={`s-${id}`} aria-labelledby={`h-${id}`} className="card scroll-mt-16 px-4 py-4 sm:px-5">
      <div className="mb-2.5 flex items-baseline justify-between gap-3 border-b border-stone/60 pb-2">
        <h2 id={`h-${id}`} className="font-display text-lg font-semibold text-ink">
          {title}
        </h2>
        {meta && <span className="text-xs text-navy/55">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-navy/50">{label}</p>
      {children}
    </div>
  );
}

function Empty({ children = "Not known yet." }: { children?: React.ReactNode }) {
  return <p className="text-sm italic text-navy/45">{children}</p>;
}

const Dash = () => <span className="text-navy/35">—</span>;

function Chips({ items, tone }: { items: string[]; tone?: "indigo" }) {
  if (!items.length) return <Empty />;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((x) => (
        <span key={x} className={`chip ${tone === "indigo" ? "bg-indigo-soft text-indigo-deep" : "bg-stone/60 text-ink/85"}`}>
          {x}
        </span>
      ))}
    </div>
  );
}

function Bullets({ items, mark = "•" }: { items: string[]; mark?: string }) {
  if (!items.length) return <Empty />;
  return (
    <ul className="space-y-1 text-sm text-ink/90">
      {items.map((x) => (
        <li key={x} className="flex gap-1.5">
          <span aria-hidden className="text-navy/40">
            {mark}
          </span>
          {x}
        </li>
      ))}
    </ul>
  );
}

function Scale({ options, value }: { options: string[]; value: string }) {
  return (
    <span className="inline-flex overflow-hidden rounded-full border border-stone text-[11px]" role="img" aria-label={value === "unknown" ? "Not known yet" : cap(value)}>
      {options.map((o) => (
        <span key={o} className={`px-2 py-0.5 ${o === value ? "bg-ink font-semibold text-paper" : "text-navy/45"}`}>
          {cap(o)}
        </span>
      ))}
    </span>
  );
}

export function KindTag({ kind }: { kind: Kind }) {
  const k = KIND_META[kind];
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-px text-[10px] font-bold uppercase tracking-wider ${KIND_STYLE[kind]}`} title={k.hint}>
      <span aria-hidden>{k.icon}</span>
      {k.label}
    </span>
  );
}

function Claims({ items, evidence }: { items: Claim[]; evidence: EvidenceItem[] }) {
  if (!items.length) return <Empty />;
  return (
    <ul className="space-y-1.5">
      {items.map((c) => (
        <li key={c.text}>
          <ClaimLine claim={c} evidence={evidence} />
        </li>
      ))}
    </ul>
  );
}

/** One statement, how we know it, and (one click away) the evidence behind it. */
function ClaimLine({ claim, evidence, big }: { claim: Claim; evidence: EvidenceItem[]; big?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!claim.text) return <Empty />;
  const { level, items } = confidenceOf(claim.refs, evidence);
  const c = CONFIDENCE[level];
  return (
    <div>
      <p className={big ? "text-base font-semibold leading-snug text-ink" : "text-sm text-ink/90"}>{claim.text}</p>
      <p className="mt-0.5 flex flex-wrap items-center gap-2">
        <KindTag kind={claim.kind} />
        {items.length ? (
          <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={`text-[11px] font-medium underline decoration-dotted underline-offset-2 hover:decoration-solid ${c.tone}`}>
            <span aria-hidden className="mr-1 tracking-tighter">
              {c.dots}
            </span>
            {c.label} · {items.length} {items.length === 1 ? "signal" : "signals"}
          </button>
        ) : (
          <span className="text-[11px] text-navy/45">No evidence yet</span>
        )}
      </p>
      {open && items.length > 0 && (
        <ul className="mt-1.5 space-y-1 rounded-lg border border-stone/70 bg-warmbg/70 p-2 text-xs text-ink/85">
          {items.map((e) => (
            <li key={e.id} className="flex gap-1.5">
              <span aria-hidden className={e.polarity === "contradictory" ? "text-coral" : "text-moss"}>
                {e.polarity === "contradictory" ? "✕" : "✓"}
              </span>
              <span>
                {e.statement}
                <span className="ml-1 text-navy/50">
                  · {e.personaId ? (getPersona(e.personaId)?.name ?? e.personaId) : "you"}
                  {e.source &&
                    (e.source.url ? (
                      <>
                        {" · "}
                        <a href={e.source.url} target="_blank" rel="noreferrer" className="underline">
                          {e.source.title}
                        </a>
                      </>
                    ) : (
                      ` · ${e.source.title}`
                    ))}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EvidenceCount({ refs, evidence }: { refs: string[]; evidence: EvidenceItem[] }) {
  const items = [...new Set(refs)].map((r) => evidence.find((e) => e.id === r)).filter((e): e is EvidenceItem => Boolean(e));
  if (!items.length) return <span>No evidence yet</span>;
  const sources = items.filter((e) => e.source).length;
  const voices = new Set(items.map((e) => e.personaId).filter(Boolean)).size;
  return (
    <span>
      {sources} {sources === 1 ? "source" : "sources"} · {voices} {voices === 1 ? "persona" : "personas"}
    </span>
  );
}

function PersonCard({ p, evidence }: { p: IdeaModel["people"][number]; evidence: EvidenceItem[] }) {
  const more = p.more;
  const extra: [string, string[]][] = (
    [
      ["Goals", more.goals],
      ["Emotional needs", more.emotional],
      ["Social needs", more.social],
      ["Alternatives they use", more.alternatives],
      ["Buying", more.buying ? [more.buying] : []],
      ["Switching barriers", more.barriers],
    ] as [string, string[]][]
  ).filter(([, v]) => v.length);
  const cited = p.refs.map((r) => evidence.find((e) => e.id === r)).filter((e): e is EvidenceItem => Boolean(e));
  return (
    <article className="rounded-xl border border-stone/80 bg-warmbg/40 p-3">
      <p className="font-semibold text-ink">{p.name}</p>
      <p className="text-xs text-navy/60">{[p.role, p.context].filter(Boolean).join(" · ")}</p>
      <dl className="mt-2 space-y-1 text-sm">
        {(
          [
            ["Need", p.need],
            ["Pain", p.pain],
            ["Today", p.behavior],
            ["JTBD", p.jtbd],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="grid grid-cols-[3.5rem_1fr] gap-2">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-navy/45">{k}</dt>
            <dd className={v ? "text-ink/90" : "italic text-navy/40"}>{v || "Not known yet"}</dd>
          </div>
        ))}
      </dl>
      {(extra.length > 0 || more.quotes.length > 0 || cited.length > 0) && (
        <details className="group mt-2">
          <summary className="cursor-pointer list-none text-xs font-semibold text-indigo marker:hidden [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">More ↓</span>
            <span className="hidden group-open:inline">Less ↑</span>
          </summary>
          <div className="mt-1.5 space-y-2 text-sm">
            {extra.map(([k, v]) => (
              <div key={k}>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/45">{k}</p>
                <Bullets items={v} />
              </div>
            ))}
            {more.quotes.map((q) => (
              <blockquote key={q} className="border-l-2 border-amber pl-2 text-sm italic text-ink/80">
                “{q}”
              </blockquote>
            ))}
            {cited.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/45">Evidence</p>
                <Bullets items={cited.map((e) => e.statement)} mark="✓" />
              </div>
            )}
          </div>
        </details>
      )}
    </article>
  );
}

function InvestigateLink({ ideaId, persona, question, compact }: { ideaId: string; persona: NextPersona; question: string; compact?: boolean }) {
  const who = NEXT_PERSONA_LABEL[persona] ?? "Remy";
  return (
    <Link
      href={investigateHref(ideaId, persona, question)}
      className={`shrink-0 whitespace-nowrap rounded-full font-semibold transition-colors ${
        compact ? "px-2 py-0.5 text-xs text-indigo hover:bg-indigo-soft" : "border border-indigo/30 bg-indigo-soft/60 px-3 py-1.5 text-xs text-indigo-deep hover:bg-indigo-soft"
      }`}
      title={`Ask ${who}`}
    >
      Investigate with {who} →
    </Link>
  );
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
