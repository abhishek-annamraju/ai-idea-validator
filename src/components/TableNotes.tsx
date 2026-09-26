"use client";

import { useState } from "react";
import { CAST_BY_ID } from "@/lib/buddies";
import { TEAM, TEAM_IDS, isTeamId } from "@/lib/investorTeam";
import { token } from "@/lib/palette";
import { THESIS_FIELDS } from "@/lib/cofounders";
import { NOTE_KINDS, NOTE_LABELS, type FounderThesis, type FounderUnknown, type NoteKind, type PitchVersion, type TableNote } from "@/lib/types";

/** Each kind of note in its own colour, so a guess never looks like a fact. */
const KIND_TOKEN: Record<NoteKind, string> = {
  fact: "moss",
  user_belief: "navy",
  assumption: "amber",
  financial_assumption: "amber",
  legal_question: "coral",
  hypothesis: "teal",
  inference: "indigo",
  customer_perspective: "terracotta",
  unknown: "stone",
};

function Face({ id, size = 28 }: { id: string; size?: number }) {
  const c = CAST_BY_ID[id];
  const t = token(c?.token ?? "stone");
  return (
    <span
      className="inline-flex shrink-0 overflow-hidden rounded-full ring-2 ring-paper"
      style={{ width: size, height: size, backgroundColor: t.soft }}
      title={c ? `${c.name} · ${c.occupation}` : undefined}
      aria-hidden
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/buddies/${id}/portrait.webp`} alt="" className="h-full w-full object-cover object-top" />
    </span>
  );
}

/**
 * The napkin at the Investor Team's table: who's there, your pitch as it
 * evolves, and everything they've tracked, each labelled for what it is (a
 * fact only with a source; everything else a belief, assumption or question).
 */
export function TableNotes({
  notes,
  pitches,
  awaiting,
  original,
  cast = [],
  unknowns = [],
  thesis = {},
}: {
  notes: TableNote[];
  pitches: PitchVersion[];
  awaiting: boolean;
  original?: string;
  /** Who's at the table (defaults to the Investor Team). */
  cast?: string[];
  /** The Potential Cofounders: founder unknowns and the founder thesis. */
  unknowns?: FounderUnknown[];
  thesis?: FounderThesis;
}) {
  const latest = pitches[pitches.length - 1];
  const earlier = pitches.slice(0, -1).reverse();
  const groups = NOTE_KINDS.map((k) => ({ kind: k, items: notes.filter((n) => n.kind === k) })).filter((g) => g.items.length);
  const ids = cast.length ? cast : TEAM_IDS;
  const founders = ids.includes("arin");
  const filled = THESIS_FIELDS.filter(([k]) => thesis[k]);
  const open = unknowns.filter((u) => u.status === "open");
  const answered = unknowns.filter((u) => u.status === "answered");
  return (
    <div className={`max-h-[inherit] text-ink ${founders ? "scroll-slim space-y-3 overflow-y-auto pr-1" : "flex flex-col gap-3"}`}>
      {/* Who's at the table */}
      <div className={`grid gap-1.5 ${ids.length === 2 ? "grid-cols-2" : "grid-cols-4"}`}>
        {ids.map((id) => {
          const c = CAST_BY_ID[id];
          const t = token(c.token);
          const team = isTeamId(id) ? TEAM[id] : null;
          return (
            <div key={id} className="flex min-w-0 flex-col items-center text-center">
              <Face id={id} size={40} />
              <p className="mt-1 text-sm font-bold leading-tight" style={{ color: t.ink }}>
                {c.name}
              </p>
              <p className="w-full truncate text-[11px] font-medium leading-tight text-navy/70" title={team?.lane ?? c.role}>
                {team?.title ?? c.occupation}
              </p>
            </div>
          );
        })}
      </div>

      {/* The pitch, as it evolves: your original words stay as they were */}
      <section aria-label={founders ? "The founder thesis" : "Your pitch, as it evolves"} className="rounded-2xl border border-teal/30 bg-teal-soft/50 p-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#276B68]">{founders ? "🌃 The founder thesis" : "✍️ Your pitch, as it evolves"}</p>
        {original && (
          <p className="mt-1 line-clamp-1 text-xs text-navy/70" title={original}>
            <span className="font-semibold uppercase tracking-wide text-navy/55">Original · </span>
            <span className="italic">&ldquo;{original}&rdquo;</span>
          </p>
        )}
        {latest ? (
          <>
            <p className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-[#276B68]">{founders ? "What we'd build, as it stands" : "Current business thesis"}</p>
            <Clamped text={`\u201c${latest.text}\u201d`} />
            {latest.changed && (
              <p className="mt-1 line-clamp-1 text-xs font-medium text-[#276B68]" title={latest.changed}>
                ↻ {latest.changed}
              </p>
            )}
            <Why v={latest} />
          </>
        ) : (
          <p className="mt-1 text-sm italic text-navy/60">It takes shape as you talk. No template to fill in.</p>
        )}
        {earlier.length > 0 && (
          <details className="group mt-1.5">
            <summary className="cursor-pointer list-none text-xs font-medium text-[#276B68] hover:underline">
              How it changed ({pitches.length} versions) <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <ol className="mt-1 space-y-1 border-l-2 border-teal/30 pl-2.5 text-xs text-navy/75">
              {earlier.map((p, i) => (
                <li key={p.createdAt + i} className="line-clamp-2" title={p.text}>
                  <span className="font-semibold text-navy/50">v{earlier.length - i}</span> {p.text}
                </li>
              ))}
            </ol>
          </details>
        )}
        {founders && filled.length > 0 && (
          <details className="group mt-1.5">
            <summary className="cursor-pointer list-none text-xs font-medium text-[#276B68] hover:underline">
              The thesis so far ({filled.length} of {THESIS_FIELDS.length}) <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <ul className="mt-1 space-y-0.5 text-xs text-ink/85">
              {filled.map(([k, label]) => (
                <li key={k} className="line-clamp-1" title={`${label}: ${thesis[k]}`}>
                  <span aria-hidden className="text-navy/40">• </span>
                  <span className="font-semibold text-navy/70">{label}:</span> {thesis[k]}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* The Cofounders: the founder unknowns they're keeping open */}
      {founders && (
        <section aria-label="Founder unknowns" className="flex min-h-0 flex-col">
          <p className="text-[11px] font-bold uppercase tracking-wider text-navy/65">
            ❓ Founder unknowns · {open.length}
            {answered.length > 0 && <span className="ml-1 font-medium normal-case tracking-normal text-moss">({answered.length} answered)</span>}
          </p>
          {unknowns.length ? (
            <ul className="mt-1.5 space-y-1.5">
              {[...open, ...answered].map((u) => {
                const c = CAST_BY_ID[u.by];
                const more = [
                  u.why && ["Why", u.why],
                  (u.evidence || u.belief) && ["So far", [u.evidence, u.belief && `we believe ${u.belief}`].filter(Boolean).join(" → ")],
                  u.changeMind && ["Would change our mind", u.changeMind],
                ].filter(Boolean) as [string, string][];
                return (
                  <li key={u.id} className={`rounded-xl bg-paper px-2.5 py-2 text-xs shadow-card ${u.status === "answered" ? "opacity-60" : ""}`}>
                    <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink" title={u.question}>
                      {u.status === "answered" ? "✓ " : ""}
                      {u.question}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className={`chip !px-1.5 !py-0 ${CONFIDENCE_STYLE[u.confidence] ?? CONFIDENCE_STYLE.low}`}>{u.confidence} confidence</span>
                      {c && (
                        <span className="font-medium" style={{ color: token(c.token).ink }}>
                          {c.name}
                        </span>
                      )}
                    </p>
                    {u.nextTest && (
                      <p className="mt-1 line-clamp-1 font-medium text-indigo-deep" title={u.nextTest}>
                        🧪 {u.nextTest}
                      </p>
                    )}
                    {more.length > 0 && (
                      <details className="group mt-0.5">
                        <summary className="cursor-pointer list-none text-[11px] text-navy/55 hover:underline">
                          More <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
                        </summary>
                        <ul className="mt-0.5 space-y-0.5 leading-snug text-navy/75">
                          {more.map(([label, text]) => (
                            <li key={label}>
                              <span aria-hidden className="text-navy/40">• </span>
                              <span className="font-semibold text-navy/60">{label}:</span> {text}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-sm italic text-navy/60">The questions you&apos;d still need answered before committing will show up here.</p>
          )}
        </section>
      )}

      {/* What's been tracked */}
      <section aria-label="What the table has tracked" className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] font-bold uppercase tracking-wider text-navy/65">📝 On the napkin</p>
          {awaiting && <span className="animate-pulse text-xs text-navy/55">jotting…</span>}
        </div>
        {groups.length ? (
          <div className={`scroll-slim mt-1.5 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 ${founders ? "" : "lg:max-h-[calc(100dvh-26rem)]"}`}>
            {groups.map((g) => {
              const t = token(KIND_TOKEN[g.kind]);
              return (
                <div key={g.kind}>
                  <p className="mb-1 flex items-center gap-1.5">
                    <span className="chip border text-[11px]" style={{ backgroundColor: t.soft, color: t.ink, borderColor: `${t.base}44` }}>
                      {NOTE_LABELS[g.kind]}
                    </span>
                    <span className="text-[11px] text-navy/50">{g.items.length}</span>
                  </p>
                  <ul className="space-y-1">
                    {g.items.map((n) => {
                      const who = CAST_BY_ID[n.by]?.name ?? "you";
                      const c = CAST_BY_ID[n.by] ? token(CAST_BY_ID[n.by].token) : null;
                      return (
                        <li key={n.id} className="rounded-lg bg-paper px-2.5 py-1.5 text-[13px] leading-snug shadow-card" style={{ borderLeft: `3px solid ${t.base}` }}>
                          <span className="line-clamp-2" title={n.text}>
                            {n.text}
                            <span className="ml-1 text-[11px] font-medium" style={{ color: c?.ink ?? "#5C564C" }}>
                              · {who}
                            </span>
                          </span>
                          {n.sources?.map((s) =>
                            s.url ? (
                              <a key={s.url} href={s.url} target="_blank" rel="noreferrer noopener" className="mt-0.5 block truncate text-[11px] text-teal hover:underline">
                                🔗 {s.title}
                              </a>
                            ) : null,
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-1 text-sm italic text-navy/60">
            Nothing yet. As you talk they&apos;ll jot down what&apos;s a fact, what&apos;s an assumption, and what needs checking.
          </p>
        )}
      </section>
    </div>
  );
}

const CONFIDENCE_STYLE: Record<string, string> = {
  low: "bg-coral-soft text-[#8F3B31]",
  some: "bg-amber-soft text-[#7A5418]",
  fair: "bg-moss-soft text-[#3B5744]",
};

/** The thesis in at most three lines; tap to read it all. */
function Clamped({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 140;
  return (
    <p className="font-display text-[15px] font-semibold leading-snug text-ink">
      <span className={open ? "" : "line-clamp-3"}>{text}</span>
      {long && (
        <button onClick={() => setOpen((o) => !o)} className="mt-0.5 block font-sans text-[11px] font-medium text-[#276B68] hover:underline">
          {open ? "less" : "more"}
        </button>
      )}
    </p>
  );
}

/** Why a version of the pitch changed, on what evidence and what it still assumes: short bullets, folded away. */
function Why({ v }: { v: PitchVersion }) {
  const rows = [
    v.why && ["Why", v.why],
    v.evidence && ["Evidence", v.evidence],
    v.assumptions?.length && ["Still assumed", v.assumptions.join("; ")],
  ].filter(Boolean) as [string, string][];
  if (!rows.length) return null;
  return (
    <details className="group mt-1">
      <summary className="cursor-pointer list-none text-xs font-medium text-[#276B68] hover:underline">
        Why it changed <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <ul className="mt-0.5 space-y-0.5 text-[11px] leading-snug text-navy/75">
        {rows.map(([label, text]) => (
          <li key={label} className="line-clamp-2" title={text}>
            <span aria-hidden className="text-navy/40">• </span>
            <span className="font-semibold text-navy/60">{label}:</span> {text}
          </li>
        ))}
      </ul>
    </details>
  );
}
