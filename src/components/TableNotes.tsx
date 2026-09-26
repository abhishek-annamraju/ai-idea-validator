"use client";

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
    <div className={`flex max-h-[inherit] flex-col gap-3 text-ink ${founders ? "scroll-slim overflow-y-auto pr-1" : ""}`}>
      {/* Who's at the table */}
      <div className={`grid gap-1.5 ${ids.length === 2 ? "grid-cols-2" : "grid-cols-4"}`}>
        {ids.map((id) => {
          const c = CAST_BY_ID[id];
          const t = token(c.token);
          const team = isTeamId(id) ? TEAM[id] : null;
          return (
            <div key={id} className="flex min-w-0 flex-col items-center text-center">
              <Face id={id} size={40} />
              <p className="mt-1 text-xs font-semibold leading-tight" style={{ color: t.ink }}>
                {c.name}
              </p>
              <p className="w-full truncate text-[10px] leading-tight text-navy/55" title={team?.lane ?? c.role}>
                {team?.title ?? c.occupation}
              </p>
            </div>
          );
        })}
      </div>

      {/* The pitch, as it evolves: your original words stay as they were */}
      <section aria-label={founders ? "The founder thesis" : "Your pitch, as it evolves"} className="rounded-2xl border border-teal/30 bg-teal-soft/40 p-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#276B68]">{founders ? "🌃 The founder thesis" : "✍️ Your pitch, as it evolves"}</p>
        {original && (
          <p className="mt-1 text-xs text-navy/60">
            <span className="font-semibold uppercase tracking-wide text-navy/45">Original idea · </span>
            <span className="italic">&ldquo;{original.length > 160 ? `${original.slice(0, 159).trim()}…` : original}&rdquo;</span>
          </p>
        )}
        {latest ? (
          <>
            <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#276B68]">{founders ? "What we'd build, as it stands" : "Current business thesis"}</p>
            <p className="font-display text-[15px] font-semibold leading-snug text-ink">&ldquo;{latest.text}&rdquo;</p>
            <Change v={latest} />
          </>
        ) : (
          <p className="mt-1 text-sm italic text-navy/55">It takes shape as you talk. No template to fill in.</p>
        )}
        {earlier.length > 0 && (
          <details className="group mt-2">
            <summary className="cursor-pointer list-none text-xs font-medium text-[#276B68] hover:underline">
              How it changed ({pitches.length} versions) <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <ol className="mt-1.5 space-y-2 border-l-2 border-teal/30 pl-3 text-xs text-navy/65">
              {earlier.map((p, i) => (
                <li key={p.createdAt + i}>
                  <span className="font-semibold text-navy/45">v{earlier.length - i}</span> {p.text}
                  <Change v={p} />
                </li>
              ))}
            </ol>
          </details>
        )}
        {founders && filled.length > 0 && (
          <details className="group mt-2" open>
            <summary className="cursor-pointer list-none text-xs font-medium text-[#276B68] hover:underline">
              The thesis so far ({filled.length} of {THESIS_FIELDS.length}) <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
            </summary>
            <dl className="mt-1.5 space-y-1 text-xs">
              {filled.map(([k, label]) => (
                <div key={k}>
                  <dt className="font-semibold text-navy/55">{label}</dt>
                  <dd className="text-ink/85">{thesis[k]}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </section>

      {/* The Cofounders: the founder unknowns they're keeping open */}
      {founders && (
        <section aria-label="Founder unknowns" className="flex min-h-0 flex-col">
          <p className="text-[11px] font-bold uppercase tracking-wider text-navy/55">
            ❓ Founder unknowns · {open.length}
            {answered.length > 0 && <span className="ml-1 font-medium normal-case tracking-normal text-moss">({answered.length} answered)</span>}
          </p>
          {unknowns.length ? (
            <ul className="scroll-slim mt-1.5 max-h-80 space-y-2 overflow-y-auto pr-1">
              {[...open, ...answered].map((u) => {
                const c = CAST_BY_ID[u.by];
                return (
                  <li key={u.id} className={`rounded-xl bg-paper p-2.5 text-xs shadow-card ${u.status === "answered" ? "opacity-60" : ""}`}>
                    <p className="text-[13px] font-semibold leading-snug text-ink">
                      {u.status === "answered" ? "✓ " : ""}
                      {u.question}
                      {c && <span className="ml-1 text-[11px] font-medium" style={{ color: token(c.token).ink }}>· {c.name}</span>}
                    </p>
                    <dl className="mt-1 space-y-0.5 leading-snug text-navy/70">
                      {u.why && <UnknownRow label="Why it matters" text={u.why} />}
                      {(u.evidence || u.belief) && (
                        <UnknownRow label="So far" text={[u.evidence, u.belief && `we believe: ${u.belief}`].filter(Boolean).join(" → ")} />
                      )}
                      <UnknownRow label="Confidence" text={u.confidence} />
                      {u.changeMind && <UnknownRow label="Would change our mind" text={u.changeMind} />}
                      {u.nextTest && <UnknownRow label="Cheapest test" text={u.nextTest} strong />}
                    </dl>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-sm italic text-navy/55">The questions you&apos;d still need answered before committing will show up here.</p>
          )}
        </section>
      )}

      {/* What's been tracked */}
      <section aria-label="What the table has tracked" className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-baseline justify-between">
          <p className="text-[11px] font-bold uppercase tracking-wider text-navy/55">📝 On the napkin</p>
          {awaiting && <span className="animate-pulse text-xs text-navy/50">jotting…</span>}
        </div>
        {groups.length ? (
          <div className={`scroll-slim mt-1.5 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1 ${founders ? "max-h-72" : "lg:max-h-[calc(100dvh-26rem)]"}`}>
            {groups.map((g) => {
              const t = token(KIND_TOKEN[g.kind]);
              return (
                <div key={g.kind}>
                  <p className="mb-1 flex items-center gap-1.5">
                    <span className="chip border text-[11px]" style={{ backgroundColor: t.soft, color: t.ink, borderColor: `${t.base}44` }}>
                      {NOTE_LABELS[g.kind]}
                    </span>
                    <span className="text-[11px] text-navy/45">{g.items.length}</span>
                  </p>
                  <ul className="space-y-1">
                    {g.items.map((n) => {
                      const who = CAST_BY_ID[n.by]?.name ?? "you";
                      const c = CAST_BY_ID[n.by] ? token(CAST_BY_ID[n.by].token) : null;
                      return (
                        <li key={n.id} className="rounded-lg bg-paper px-2.5 py-1.5 text-[13px] leading-snug shadow-card" style={{ borderLeft: `3px solid ${t.base}` }}>
                          {n.text}
                          <span className="ml-1 text-[11px] font-medium" style={{ color: c?.ink ?? "#5C564C" }}>
                            · {who}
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
          <p className="mt-1 text-sm italic text-navy/55">
            Nothing yet. As you talk they&apos;ll jot down what&apos;s a fact, what&apos;s an assumption, and what needs checking.
          </p>
        )}
      </section>
    </div>
  );
}

/** What changed in a version of the pitch, why, on what evidence, and what it still assumes. */
function Change({ v }: { v: PitchVersion }) {
  if (!v.changed && !v.why && !v.evidence && !v.assumptions?.length) return null;
  return (
    <dl className="mt-1 space-y-0.5 text-[11px] leading-snug text-navy/65">
      {v.changed && (
        <div>
          <dt className="inline font-semibold text-navy/50">What changed: </dt>
          <dd className="inline">{v.changed}</dd>
        </div>
      )}
      {v.why && (
        <div>
          <dt className="inline font-semibold text-navy/50">Why: </dt>
          <dd className="inline">{v.why}</dd>
        </div>
      )}
      {v.evidence && (
        <div>
          <dt className="inline font-semibold text-navy/50">Evidence: </dt>
          <dd className="inline">{v.evidence}</dd>
        </div>
      )}
      {v.assumptions?.length ? (
        <div>
          <dt className="inline font-semibold text-navy/50">Still assumed: </dt>
          <dd className="inline">{v.assumptions.join("; ")}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function UnknownRow({ label, text, strong = false }: { label: string; text: string; strong?: boolean }) {
  return (
    <div>
      <dt className="inline font-semibold text-navy/50">{label}: </dt>
      <dd className={`inline ${strong ? "font-medium text-indigo-deep" : ""}`}>{text}</dd>
    </div>
  );
}
