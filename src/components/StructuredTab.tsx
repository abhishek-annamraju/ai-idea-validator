"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { getPersona } from "@/lib/personas";
import { KIND_META, NEXT_PERSONA_LABEL, PART_NAMES, confidenceOf, investigateHref, type Claim, type Confidence, type IdeaModel, type Kind } from "@/lib/ideaModel";
import type { EvidenceItem, Idea } from "@/lib/types";

/**
 * "Everything in 5 mins": the mental model of the idea (the evidence room is
 * "Everything Detailed"). The idea in 30 seconds at the top, the landscape in
 * the middle, what we know and don't at the bottom, and one next question.
 */

const KIND_STYLE: Record<Kind, string> = {
  fact: "border-moss/50 bg-moss-soft text-[#3B5744]",
  observation: "border-teal/50 bg-teal-soft text-[#276B68]",
  hypothesis: "border-dashed border-indigo/50 bg-indigo-soft/70 text-indigo-deep",
  assumption: "border-dashed border-amber/60 bg-amber-soft/80 text-[#7A5418]",
  unknown: "border-dotted border-navy/30 bg-stone/40 text-navy/70",
};

const STRENGTH: Record<Confidence, { label: string; dot: string }> = {
  high: { label: "Strong", dot: "bg-moss" },
  medium: { label: "Some", dot: "bg-amber" },
  low: { label: "Weak", dot: "bg-coral" },
};

const STATUS = {
  validated: { label: "Validated", cls: "bg-moss-soft text-[#3B5744]" },
  partial: { label: "Partially supported", cls: "bg-amber-soft text-[#7A5418]" },
  unvalidated: { label: "Unvalidated", cls: "bg-stone/70 text-navy/70" },
} as const;

const GAP_ICON = { contradiction: "⇄", unknown: "?", gap: "◌", risk: "!" } as const;

export function StructuredTab({
  idea,
  model: m,
  live,
  pending,
  onRefresh,
  onOpenDetailed,
}: {
  idea: Idea;
  model: IdeaModel;
  live: boolean;
  pending: number;
  onRefresh: () => void;
  onOpenDetailed: () => void;
}) {
  const ev = idea.evidence;
  const done = PART_NAMES.length - pending;
  return (
    <div className="space-y-3">
      {/* Status */}
      <div className="flex items-center justify-between gap-3 px-1 text-[11px] text-navy/55">
        <span>
          {pending > 0 ? (
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-indigo" /> Synthesising… {done} of {PART_NAMES.length}
            </span>
          ) : live ? (
            `AI synthesis of ${ev.length} evidence`
          ) : (
            `From what's recorded · ${ev.length} evidence`
          )}
        </span>
        <button onClick={onRefresh} disabled={pending > 0} className="rounded-full px-1.5 py-0.5 font-semibold text-indigo hover:bg-indigo-soft disabled:opacity-40" aria-label="Refresh everything in 5 mins">
          ↻ Refresh
        </button>
      </div>

      {/* ——— THE IDEA ——— */}
      <section aria-label="The idea" className="card overflow-hidden">
        <div className="border-b border-stone/70 bg-gradient-to-br from-indigo-soft/60 via-paper to-amber-soft/50 px-4 py-3 sm:px-5">
          <p className="label-eyebrow">💡 Idea</p>
          <h2 className="mt-0.5 font-display text-lg font-semibold leading-snug text-ink sm:text-xl">{m.idea.line || <NotYet />}</h2>
          <Clamp className="mt-0.5 text-sm text-navy/75" text={[m.idea.does, m.idea.forWhom && `For ${m.idea.forWhom}`].filter(Boolean).join(" · ")} />
        </div>
        <div className="grid sm:grid-cols-2">
          <Cell icon="🎯" title="Customer">
            <Lead claim={m.customer.primary} evidence={ev} empty="Customer not established yet" />
            <Rows
              rows={[
                ["User", m.customer.user],
                ["Buyer", m.customer.buyer],
                ["Best fit", m.customer.bestFit],
              ]}
            />
            <Chips items={m.customer.segments} />
          </Cell>
          <Cell icon="🔥" title="Problem">
            <Lead claim={m.problem.core} evidence={ev} empty="Problem not established yet" />
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-navy/60">
              <Pill label="Severity" value={m.problem.severity} />
              <Pill label="Frequency" value={m.problem.frequency} />
            </p>
            <Chips items={m.problem.who} />
          </Cell>
          <Cell icon="⚙️" title="Solution">
            <Lead claim={m.solution.hypothesis} evidence={ev} empty="Solution not defined yet" />
            {m.solution.capabilities.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {m.solution.capabilities.map((c) => (
                  <span key={c.name} className={`chip !px-2 !py-0.5 ${c.backed ? "bg-moss-soft text-[#3B5744]" : "border border-dashed border-indigo/40 bg-indigo-soft/50 text-indigo-deep"}`} title={c.backed ? "Backed by evidence" : "Hypothesis"}>
                    {c.backed ? "✓" : "△"} {c.name}
                  </span>
                ))}
              </div>
            )}
            {m.solution.mapping.length > 0 && (
              <More label={`Problem → capability (${m.solution.mapping.length})`}>
                <ul className="space-y-0.5 text-xs">
                  {m.solution.mapping.map((x) => (
                    <li key={x.problem} className="text-ink/80">
                      {x.problem} <span className="text-navy/40">→</span> {x.capability ? <b className="font-semibold text-indigo-deep">{x.capability}</b> : <span className="text-coral">not addressed</span>}
                    </li>
                  ))}
                </ul>
              </More>
            )}
          </Cell>
          <Cell icon="💎" title="Value">
            <Lead claim={m.value.primary} evidence={ev} empty="Value not established yet" />
            <Chips items={m.value.outcomes} tone="moss" />
          </Cell>
        </div>
      </section>

      {/* ——— THE LANDSCAPE ——— */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile icon="🔄" title="Current reality">
          {m.reality.today ? <Clamp text={m.reality.today} className="text-sm font-medium text-ink" /> : null}
          <Capped
            items={m.reality.patterns.map((p) => (
              <span key={p.name}>
                <b className="font-semibold text-ink">{p.name}</b>
                <span className="ml-1 text-[10px] uppercase tracking-wide text-navy/40">{p.kind}</span>
                {p.note && <span className="text-ink/75"> · {p.note}</span>}
              </span>
            ))}
            empty={m.reality.today ? null : "How people cope today isn't established yet"}
          />
        </Tile>
        <Tile icon="🧩" title="Unmet need">
          <Lead claim={m.unmet.main} evidence={ev} empty="Unmet need not established yet" />
          <Capped items={m.unmet.supporting.map((c) => <span key={c.text}>{c.text}</span>)} />
        </Tile>
        <Tile icon="📊" title="Market / opportunity">
          <Lead claim={m.market.context} evidence={ev} empty="Market opportunity not established yet" />
          <Capped items={m.market.signals.map((c) => <span key={c.text}>{c.text}</span>)} />
          <p className="mt-1 text-[11px] text-navy/55">Size: {m.market.size || "not established"}</p>
          <Chips items={m.market.segments} />
        </Tile>
        <Tile icon="🏆" title="Competitive landscape">
          <Capped
            items={m.competition.items.map((c) => (
              <span key={c.name}>
                <b className="font-semibold text-ink">{c.name}</b>
                <span className="ml-1 text-[10px] uppercase tracking-wide text-navy/40">{c.type}</span>
                <span className="block text-xs text-ink/75">
                  {[c.serves, c.solves].filter(Boolean).join(" → ")}
                  {c.missing && <span className="text-coral"> · Missing: {c.missing}</span>}
                </span>
              </span>
            ))}
            empty={m.competition.fit ? null : "What already exists isn't established yet"}
          />
          {m.competition.fit && <Clamp text={`↳ ${m.competition.fit}`} className="mt-1.5 border-t border-stone/60 pt-1.5 text-xs text-ink/80" />}
        </Tile>
        <Tile icon="💰" title="Business model">
          <Lead claim={m.business.whoPays} evidence={ev} empty="Business model not established yet" />
          <Rows
            rows={[
              ["Pays for", m.business.payFor],
              ["Model", m.business.model],
              ["Buying", m.business.dynamics],
            ]}
          />
        </Tile>
        <Tile icon="🚧" title="Adoption barriers">
          <Capped
            items={m.barriers.map((b) => (
              <span key={b.text}>
                {b.tag && <span className="mr-1 rounded bg-coral-soft px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-[#8A3B2E]">{b.tag}</span>}
                {b.text}
              </span>
            ))}
            empty="Barriers not established yet"
          />
        </Tile>
      </div>

      {/* ——— THE KNOWLEDGE STATE ——— */}
      <section aria-label="What we've learned" className="card px-4 py-3 sm:px-5">
        <Title icon="🧠" title="What we've learned" />
        {m.learned.length ? (
          <ol className="mt-1 space-y-2">
            {m.learned.map((l, i) => (
              <li key={l.text} className="grid grid-cols-[1.25rem_1fr] gap-1">
                <span className="font-display text-sm font-semibold text-indigo">{i + 1}</span>
                <div>
                  <p className="text-sm font-semibold leading-snug text-ink">{l.text}</p>
                  {l.detail && <Clamp text={l.detail} className="text-xs text-navy/65" />}
                  <Trace refs={l.refs} evidence={ev} onOpenDetailed={onOpenDetailed} />
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <NotYet>Nothing has changed our thinking yet. Talk to someone to start learning.</NotYet>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <Tile icon="🧪" title="Key assumptions">
          {m.assumptions.length ? (
            <ul className="space-y-1.5">
              {m.assumptions.map((a) => (
                <li key={a.text} className="text-sm text-ink/90">
                  {a.text}
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className={`rounded px-1.5 py-px text-[10px] font-semibold ${STATUS[a.status].cls}`}>{STATUS[a.status].label}</span>
                    <span className="text-[10px] uppercase tracking-wide text-navy/40">{a.area}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <NotYet />
          )}
        </Tile>
        <Tile icon="⚠️" title="Gaps & risks">
          {m.gaps.length ? (
            <ul className="space-y-1.5">
              {m.gaps.map((g) => (
                <li key={g.text} className="flex gap-1.5 text-sm text-ink/90">
                  <span aria-hidden className={`mt-px w-3 shrink-0 text-center font-bold ${g.impact === "high" ? "text-coral" : "text-navy/45"}`}>
                    {GAP_ICON[g.type]}
                  </span>
                  <span>
                    {g.text}
                    <span className="ml-1.5 whitespace-nowrap text-[10px] uppercase tracking-wide text-navy/45">
                      {g.type} · {g.impact} impact
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <NotYet />
          )}
        </Tile>
      </div>

      {/* ——— NEXT THING TO FIGURE OUT ——— */}
      {m.next.question && (
        <section aria-label="Next thing to figure out" className="flex flex-col gap-2 rounded-2xl border border-indigo/30 bg-indigo-soft/60 px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-deep">🎯 Next thing to figure out</p>
            <p className="font-display text-base font-semibold leading-snug text-ink">{m.next.question}</p>
            {m.next.why && <p className="text-xs text-navy/65">{m.next.why}</p>}
          </div>
          <Link href={investigateHref(idea.id, m.next.persona, m.next.question)} className="btn-primary shrink-0 !px-4 !py-2 text-sm">
            Investigate with {NEXT_PERSONA_LABEL[m.next.persona] ?? "Remy"} →
          </Link>
        </section>
      )}

      <p className="flex flex-wrap items-center gap-1.5 px-1 pb-1 text-[11px] text-navy/55">
        {(Object.keys(KIND_META) as Kind[]).map((k) => (
          <KindTag key={k} kind={k} />
        ))}
        <span className="ml-1">Strength is counted from the evidence behind each line.</span>
      </p>
    </div>
  );
}

// ——— Pieces ————————————————————————————————————————————————————————————

function Title({ icon, title }: { icon: string; title: string }) {
  return (
    <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-navy/60">
      <span aria-hidden className="text-sm">
        {icon}
      </span>
      {title}
    </p>
  );
}

function Cell({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 border-stone/60 px-4 py-3 sm:px-5 [&:not(:first-child)]:border-t sm:odd:border-r sm:[&:nth-child(2)]:border-t-0">
      <Title icon={icon} title={title} />
      <div className="mt-1">{children}</div>
    </div>
  );
}

function Tile({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="card min-w-0 px-4 py-3">
      <Title icon={icon} title={title} />
      <div className="mt-1">{children}</div>
    </section>
  );
}

/**
 * Long text, kept to a couple of lines: hover shows it all, and a click (or a
 * tap, on a phone) opens it in place. Only interactive when it's actually cut.
 */
function Clamp({ text, className = "", lines = 2 }: { text: string; className?: string; lines?: 2 | 3 }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setCut(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  const clamp = open ? "" : lines === 2 ? "line-clamp-2" : "line-clamp-3";
  const toggle = () => setOpen((o) => !o);
  return (
    <span
      ref={ref}
      className={`${open ? "block" : clamp} ${cut || open ? "cursor-pointer" : ""} ${className}`}
      title={cut && !open ? text : undefined}
      {...(cut || open
        ? {
            role: "button",
            tabIndex: 0,
            "aria-expanded": open,
            onClick: toggle,
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggle();
              }
            },
          }
        : {})}
    >
      {text}
    </span>
  );
}

function NotYet({ children = "Not established yet" }: { children?: React.ReactNode }) {
  return <span className="block text-sm italic text-navy/45">{children}</span>;
}

/** The key statement of a part: what it says, how we know it, and how strongly. */
function Lead({ claim, evidence, empty }: { claim: Claim; evidence: EvidenceItem[]; empty: string }) {
  if (!claim.text) return <NotYet>{empty}</NotYet>;
  return (
    <div>
      <Clamp text={claim.text} className="text-sm font-medium leading-snug text-ink" />
      <div className="mt-0.5 flex flex-wrap items-center gap-2">
        <KindTag kind={claim.kind} />
        <Trace refs={claim.refs} evidence={evidence} inline />
      </div>
    </div>
  );
}

/** "● Strong · 4 signals": click to see the evidence behind it. */
function Trace({ refs, evidence, inline, onOpenDetailed }: { refs: string[]; evidence: EvidenceItem[]; inline?: boolean; onOpenDetailed?: () => void }) {
  const [open, setOpen] = useState(false);
  const { level, items } = confidenceOf(refs, evidence);
  // Nothing behind it: the kind label (hypothesis, assumption…) already says so.
  if (!items.length) return null;
  const s = STRENGTH[level];
  return (
    <span className={inline ? "contents" : "block"}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-1 text-[11px] font-medium text-navy/65 underline decoration-dotted underline-offset-2 hover:text-ink">
        <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
        {s.label} · {items.length} {items.length === 1 ? "signal" : "signals"}
      </button>
      {open && (
        <span className="mt-1 block w-full rounded-lg border border-stone/70 bg-warmbg/70 p-2 text-xs text-ink/85">
          {items.map((e) => (
            <span key={e.id} className="flex gap-1.5 py-0.5">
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
            </span>
          ))}
          {onOpenDetailed && (
            <button onClick={onOpenDetailed} className="mt-1 font-semibold text-indigo hover:underline">
              Open in Everything Detailed →
            </button>
          )}
        </span>
      )}
    </span>
  );
}

export function KindTag({ kind }: { kind: Kind }) {
  const k = KIND_META[kind];
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wider ${KIND_STYLE[kind]}`} title={k.hint}>
      <span aria-hidden>{k.icon}</span>
      {k.label}
    </span>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <dl className="mt-1.5 space-y-0.5 text-xs">
      {shown.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[4.25rem_1fr] gap-2">
          <dt className="text-navy/50">{k}</dt>
          <dd className="min-w-0 text-ink/85">
            <Clamp text={v} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Chips({ items, tone }: { items: string[]; tone?: "moss" }) {
  if (!items.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {items.map((x) => (
        <span key={x} className={`chip !px-2 !py-0.5 ${tone === "moss" ? "bg-moss-soft text-[#3B5744]" : "bg-stone/60 text-ink/80"}`}>
          {x}
        </span>
      ))}
    </div>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  const hot = value === "critical" || value === "high" || value === "daily" || value === "frequent";
  return (
    <span className={`rounded-full border px-2 py-0.5 ${value === "unknown" ? "border-stone text-navy/45" : hot ? "border-coral/40 bg-coral-soft/60 font-semibold text-[#8A3B2E]" : "border-stone bg-paper font-semibold text-ink/80"}`}>
      {label}: {value === "unknown" ? "not established" : value}
    </span>
  );
}

/** Three at most, the rest one click away. */
function Capped({ items, empty = null }: { items: React.ReactNode[]; empty?: string | null }) {
  if (!items.length) return empty ? <NotYet>{empty}</NotYet> : null;
  const Row = ({ n }: { n: React.ReactNode }) => (
    <li className="flex gap-1.5 text-sm text-ink/90">
      <span aria-hidden className="text-navy/35">
        •
      </span>
      <span className="min-w-0">{n}</span>
    </li>
  );
  return (
    <>
      <ul className="mt-1 space-y-1">
        {items.slice(0, 3).map((n, i) => (
          <Row key={i} n={n} />
        ))}
      </ul>
      {items.length > 3 && (
        <More label={`+${items.length - 3} more`}>
          <ul className="space-y-1">
            {items.slice(3).map((n, i) => (
              <Row key={i} n={n} />
            ))}
          </ul>
        </More>
      )}
    </>
  );
}

function More({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group mt-1">
      <summary className="cursor-pointer list-none text-[11px] font-semibold text-indigo marker:hidden [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">{label} ↓</span>
        <span className="hidden group-open:inline">Less ↑</span>
      </summary>
      <div className="mt-1">{children}</div>
    </details>
  );
}
