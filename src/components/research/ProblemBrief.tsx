"use client";

import Link from "next/link";
import { Inline } from "@/components/ChatBits";
import { ResearcherAvatar } from "@/components/research/bits";
import { BRIEF_QUESTIONS, type BriefPoint, type BriefStrength, type ProblemBrief, type ResearchSession, type SegmentRow } from "@/lib/research/types";

/** How well the evidence backs a point, in words (Naya never scores people). */
const STRENGTH: Record<BriefStrength, { label: string; className: string }> = {
  strong: { label: "Strong evidence", className: "bg-moss-soft text-[#3E5E48]" },
  some: { label: "Some evidence", className: "bg-teal-soft text-[#2A6E6B]" },
  weak: { label: "Weak evidence", className: "bg-amber-soft text-[#7A5418]" },
  unknown: { label: "Unknown", className: "bg-stone/70 text-navy/60" },
};

function Strength({ s }: { s: BriefStrength }) {
  return <span className={`chip ${STRENGTH[s].className}`}>{STRENGTH[s].label}</span>;
}

/** Links to the findings a point rests on (they open in the investigation below). */
function Basis({ ids, session }: { ids: string[]; session: ResearchSession }) {
  const found = ids.filter((id) => session.findings.some((f) => f.id === id));
  if (!found.length) return null;
  return (
    <span className="text-[11px] text-navy/55">
      based on{" "}
      {found.slice(0, 4).map((id, i) => (
        <Link key={id} href={`?f=${id}`} scroll={false} className="text-teal underline-offset-2 hover:underline">
          {i ? ", " : ""}finding {session.findings.findIndex((f) => f.id === id) + 1}
        </Link>
      ))}
      {found.length > 4 ? ` +${found.length - 4} more` : ""}
    </span>
  );
}

function Answer({ label, p, session }: { label: string; p: BriefPoint; session: ResearchSession }) {
  return (
    <div className="rounded-2xl border border-stone/70 bg-warmbg/50 p-3.5">
      <p className="text-[11px] font-bold uppercase tracking-wider text-navy/55">{label}</p>
      <p className={`mt-1 text-sm leading-snug ${p.strength === "unknown" ? "text-navy/55" : "text-ink"}`}>
        <Inline text={p.text} />
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Strength s={p.strength} />
        <Basis ids={p.findingIds} session={session} />
      </div>
    </div>
  );
}

const ROWS: { key: keyof Omit<SegmentRow, "segment" | "evidence" | "findingIds">; label: string }[] = [
  { key: "frequency", label: "How often" },
  { key: "severity", label: "How severe" },
  { key: "workaround", label: "Today's workaround" },
  { key: "spend", label: "Spend / effort today" },
  { key: "trigger", label: "Trigger" },
  { key: "barriers", label: "Barriers" },
  { key: "urgency", label: "Urgency" },
];

const cellText = (v: string) => (v.trim().toLowerCase() === "unknown" ? <span className="text-navy/40">unknown</span> : v);

function SegmentTable({ rows }: { rows: SegmentRow[] }) {
  return (
    <>
      {/* Laptop: segments side by side */}
      <div className="hidden overflow-x-auto rounded-2xl border border-stone/70 md:block">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="bg-warmbg/70">
              <th scope="col" className="w-40 p-3 text-[11px] font-bold uppercase tracking-wider text-navy/55">
                Segment
              </th>
              {rows.map((r) => (
                <th key={r.segment} scope="col" className="p-3 align-top font-semibold text-ink">
                  {r.segment}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.key} className="border-t border-stone/60">
                <th scope="row" className="p-3 align-top text-xs font-semibold text-navy/65">
                  {row.label}
                </th>
                {rows.map((r) => (
                  <td key={r.segment} className="p-3 align-top text-navy/80">
                    {cellText(r[row.key])}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-stone/60">
              <th scope="row" className="p-3 align-top text-xs font-semibold text-navy/65">
                Evidence
              </th>
              {rows.map((r) => (
                <td key={r.segment} className="p-3 align-top">
                  <Strength s={r.evidence} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {/* Phone: one card per segment */}
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <div key={r.segment} className="rounded-2xl border border-stone/70 bg-warmbg/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-ink">{r.segment}</p>
              <Strength s={r.evidence} />
            </div>
            <dl className="mt-2 space-y-1.5 text-sm">
              {ROWS.map((row) => (
                <div key={row.key}>
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-navy/50">{row.label}</dt>
                  <dd className="text-navy/80">{cellText(r[row.key])}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items.length) return null;
  return (
    <div>
      <p className={`mb-1.5 text-sm font-semibold ${tone}`}>{title}</p>
      <ul className="space-y-1 text-sm text-navy/80">
        {items.map((x, i) => (
          <li key={i} className="flex gap-2">
            <span aria-hidden className="text-navy/35">
              •
            </span>
            <span>
              <Inline text={x} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Naya's read on the people and the problem: who has it, how much they care,
 * what they do about it, segment by segment, with the evidence behind each
 * point. Never a verdict on who to build for: that stays with you.
 */
export function ProblemBriefCard({ brief, session }: { brief: ProblemBrief; session: ResearchSession }) {
  return (
    <section id="people" aria-label="Naya's read on the people and the problem" className="card scroll-mt-20 bg-paper/95 p-5 backdrop-blur sm:p-6">
      <div className="flex items-start gap-3">
        <ResearcherAvatar id="problem" size={48} />
        <div className="min-w-0">
          <p className="label-eyebrow">🌱 Naya pulled it together</p>
          <h2 className="font-display text-2xl font-semibold leading-tight text-ink">The people &amp; the problem</h2>
          <p className="mt-1 text-sm text-navy/65">
            What the evidence says about who has this problem and how much they care. Not a verdict: who to build for is your call.
          </p>
        </div>
      </div>

      {brief.leaning && (
        <div className="mt-4 rounded-2xl border-l-4 border-coral bg-coral-soft/50 p-4">
          <p className="text-[15px] leading-snug text-ink">
            <Inline text={brief.leaning.text} />
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Strength s={brief.leaning.strength} />
            <Basis ids={brief.leaning.findingIds} session={session} />
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {BRIEF_QUESTIONS.map(({ key, label }) => (
          <Answer key={key} label={label} p={brief.answers[key]} session={session} />
        ))}
      </div>

      {brief.segments.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-sm font-semibold text-ink">Comparing the segments the evidence shows</p>
          <SegmentTable rows={brief.segments} />
        </div>
      )}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <List title="💪 Strongest evidence" items={brief.strongest} tone="text-[#3E5E48]" />
        <List title="🪶 Weakest links" items={brief.weakest} tone="text-[#7A5418]" />
        <List title="✅ What the evidence supports" items={brief.supports} tone="text-teal" />
        <List title="⚖️ What it contradicts" items={brief.contradicts} tone="text-coral" />
        <List title="↔️ How the segments differ" items={brief.differences} tone="text-navy/75" />
        <List title="❓ Still unknown" items={brief.unknowns} tone="text-navy/75" />
      </div>
      {!brief.live && (
        <p className="mt-4 text-xs text-navy/50">Pulled together from the team&apos;s findings as they stand, without a fresh look at the sources.</p>
      )}
    </section>
  );
}
