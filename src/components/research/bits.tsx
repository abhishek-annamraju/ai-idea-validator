"use client";

import { useEffect, useState } from "react";
import { ProvenanceTag } from "@/components/atoms";
import { Inline } from "@/components/ChatBits";
import { token } from "@/lib/palette";
import { RESEARCHER_BY_ID, type ResearcherId } from "@/lib/research/team";
import { EVIDENCE_TYPE_LABEL, type ResearchFinding, type ResearchSession } from "@/lib/research/types";

/** A researcher's face: her portrait on her colour, with a quiet pulse while she works. */
export function ResearcherAvatar({
  id,
  size = 44,
  working = false,
  className = "",
}: {
  id: ResearcherId;
  size?: number;
  working?: boolean;
  className?: string;
}) {
  const r = RESEARCHER_BY_ID[id];
  const t = token(r.token);
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ring-2 ring-paper ${className}`}
      style={{ width: size, height: size, backgroundColor: t.soft }}
      title={`${r.name} · ${r.title}`}
      aria-hidden
    >
      {working && <span className="absolute inset-0 z-10 animate-pulsering rounded-full" style={{ boxShadow: `0 0 0 2px ${t.base}` }} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/buddies/${r.castId}/portrait.webp`} alt="" className="h-full w-full rounded-full object-cover object-top" />
    </span>
  );
}

export function researcherColor(id: ResearcherId) {
  return token(RESEARCHER_BY_ID[id].token);
}

/** What kind of source backs a finding, in words (research playbook tiers). */
export const TIER_BADGE: Record<string, string> = {
  primary: "official source",
  secondary: "industry source",
  community: "people talking",
  low: "weak source",
};

const KIND_BADGE: Partial<Record<ResearchFinding["kind"], string>> = {
  competitor: "competitor",
  substitute: "substitute",
  dependency: "dependency",
  risk: "risk",
  gap: "gap",
  money: "money",
  pattern: "pattern",
  signal: "signal",
  unknown: "still unknown",
  lead: "lead",
};

/** One finding, as an index card on the board. */
export function FindingCard({
  f,
  session,
  rank,
  highlight = false,
  compact = false,
  collapsible = false,
}: {
  f: ResearchFinding;
  session: ResearchSession;
  rank?: number;
  highlight?: boolean;
  compact?: boolean;
  /** Just the headline until you click it (the full investigation: less to take in at once). */
  collapsible?: boolean;
}) {
  const r = RESEARCHER_BY_ID[f.researcherId];
  const t = token(r.token);
  const [open, setOpen] = useState(!collapsible || highlight);
  useEffect(() => {
    if (highlight) setOpen(true);
  }, [highlight]);
  if (!open)
    return (
      <button
        type="button"
        id={`finding-${f.id}`}
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="relative w-full scroll-mt-24 rounded-2xl border bg-paper py-3 pl-4 pr-9 text-left shadow-card transition-shadow hover:shadow-lift"
        style={{ borderColor: `${t.base}40` }}
      >
        <span aria-hidden className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{ backgroundColor: t.base }} />
        <span className="flex items-start gap-3">
          {typeof rank === "number" && (
            <span className="mt-0.5 font-display text-2xl font-semibold leading-none" style={{ color: t.base }}>
              {rank}
            </span>
          )}
          <span className="block min-w-0 text-[15px] leading-snug text-ink">
            <Inline text={f.statement} />
          </span>
        </span>
        <span aria-hidden className="absolute right-3 top-3 text-navy/40">
          ⌄
        </span>
      </button>
    );
  const sources = f.sourceIds.map((id) => session.sources.find((s) => s.id === id)).filter(Boolean);
  const conflict = session.contradictions.find((c) => c.findingIds.includes(f.id));
  const related = f.relatedFindingIds.map((id) => session.findings.find((x) => x.id === id)).filter(Boolean) as ResearchFinding[];
  return (
    <article
      id={`finding-${f.id}`}
      data-note-from={`${r.name} · research`}
      className={`relative scroll-mt-24 rounded-2xl border bg-paper p-4 shadow-card transition-shadow ${
        highlight ? "animate-pop ring-2 ring-offset-2 ring-offset-warmbg" : ""
      }`}
      style={{ borderColor: `${t.base}40`, ...(highlight ? { ["--tw-ring-color" as string]: t.base } : {}) }}
    >
      <span aria-hidden className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{ backgroundColor: t.base }} />
      {collapsible && (
        <button type="button" onClick={() => setOpen(false)} aria-expanded className="absolute right-3 top-3 rounded-full px-1 text-navy/40 hover:bg-stone/60 hover:text-ink" aria-label="Show just the headline">
          ⌃
        </button>
      )}
      <div className={`flex items-start gap-3 ${collapsible ? "pr-5" : ""}`}>
        {typeof rank === "number" && (
          <span className="mt-0.5 font-display text-2xl font-semibold leading-none" style={{ color: t.base }}>
            {rank}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className={`${compact ? "text-sm" : "text-[15px]"} leading-snug text-ink`}>
            <Inline text={f.statement} />
          </p>
          {!compact && f.detail && <p className="mt-1 text-sm text-navy/65">{f.detail}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: t.ink }}>
              <ResearcherAvatar id={f.researcherId} size={18} />
              {r.name}
            </span>
            <ProvenanceTag kind={f.provenance} />
            {KIND_BADGE[f.kind] && <span className="chip bg-warmbg text-navy/70">{KIND_BADGE[f.kind]}</span>}
            {f.sourceTier && TIER_BADGE[f.sourceTier] && <span className="chip bg-teal-soft/70 text-navy/70">{TIER_BADGE[f.sourceTier]}</span>}
            {f.evidenceType && <span className="chip bg-coral-soft/70 text-navy/70">{EVIDENCE_TYPE_LABEL[f.evidenceType]}</span>}
            {f.segment && <span className="chip bg-stone/70 text-navy/70">👥 {f.segment}</span>}
            {f.surprising && <span className="chip bg-amber-soft text-[#7A5418]">✨ surprising</span>}
            {f.challenges && <span className="chip bg-coral-soft text-coral">challenges an assumption</span>}
            {conflict && <span className="chip bg-coral-soft text-coral">⚖️ conflicting evidence</span>}
            {f.answersPriority && <span className="chip bg-indigo-soft text-indigo-deep">you asked</span>}
          </div>
          {!compact && f.quote && (
            <blockquote className="mt-2 border-l-2 pl-3 text-xs italic text-navy/70" style={{ borderColor: `${t.base}88` }}>
              <span className="not-italic font-semibold text-navy/55">What the source says: </span>&ldquo;{f.quote}&rdquo;
            </blockquote>
          )}
          {!compact && sources.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs">
              {sources.map((s) => (
                <li key={s!.id} className="truncate">
                  <span aria-hidden>🔗 </span>
                  {s!.url ? (
                    <a href={s!.url} target="_blank" rel="noreferrer noopener" className="text-teal underline-offset-2 hover:underline">
                      {s!.title}
                    </a>
                  ) : (
                    s!.title
                  )}
                </li>
              ))}
            </ul>
          )}
          {!compact && related.length > 0 && (
            <p className="mt-2 text-xs text-navy/60">
              <span aria-hidden>🧵 </span>
              Connects to {related.map((x) => `${RESEARCHER_BY_ID[x.researcherId].name}'s "${x.statement.length > 70 ? `${x.statement.slice(0, 69)}…` : x.statement}"`).join("; ")}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
