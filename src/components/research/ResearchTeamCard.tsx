"use client";

import Link from "next/link";
import { Inline } from "@/components/ChatBits";
import { ResearcherAvatar, researcherColor } from "@/components/research/bits";
import { domainStatus, meaningfulFindings, progress, topFindings } from "@/lib/research/director";
import { RESEARCH_TEAM } from "@/lib/research/team";
import type { Idea } from "@/lib/types";

/**
 * Your research team, from the Observatory: an invitation before you've hired
 * them, then a live view of their desks while they work (each beat filling in
 * as findings arrive), then the top findings once there's enough to say.
 */
export function ResearchTeamCard({ idea }: { idea: Idea }) {
  const session = idea.research?.[idea.research.length - 1];
  const href = `/idea/${idea.id}/research`;

  if (!session || session.status === "meeting") {
    return (
      <div className="card overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/scenes/research-team.webp"
          alt="Naya (problem, people & need), Aarini (business & competition) and Vera (technology & operations) at their desks"
          className="w-full"
        />
        <div className="bg-gradient-to-br from-teal-soft via-paper to-indigo-soft p-5">
          <p className="label-eyebrow">🔬 The Research Triplets</p>
          <p className="mt-1 font-display text-lg font-semibold leading-snug text-ink">Naya finds the human truth. Aarini, the commercial truth. Vera, the practical truth.</p>
          <ul className="mt-3 space-y-2">
            {RESEARCH_TEAM.map((r) => (
              <li key={r.id} className="flex items-start gap-2.5 text-sm">
                <ResearcherAvatar id={r.id} size={30} />
                <span>
                  <span className="font-semibold" style={{ color: researcherColor(r.id).ink }}>
                    {r.name}
                  </span>{" "}
                  <span className="text-navy/60">· {r.title}</span>
                  <span className="block text-ink/75">&ldquo;{r.oneLiner}&rdquo;</span>
                </span>
              </li>
            ))}
          </ul>
          <Link href={href} className="btn-primary mt-4 w-full justify-center">
            {session ? "Back to their office →" : "Visit the research triplets →"}
          </Link>
        </div>
      </div>
    );
  }

  const p = progress(session);
  const complete = session.status === "complete";
  const top = session.topAnnounced || complete ? topFindings(session, 3) : [];
  return (
    <div className="card overflow-hidden" aria-live="polite">
      <div className="border-b border-stone/70 bg-gradient-to-r from-coral-soft/50 via-indigo-soft/40 to-teal-soft/50 px-5 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="label-eyebrow">🔬 {complete ? "Research complete" : session.pauseReason === "signal_scan" ? "Signal scan ready for you" : session.paused ? "Research paused" : "Research in progress"}</p>
          <span className="text-xs font-medium text-navy/60">{meaningfulFindings(session).length} findings</span>
        </div>
        <p className="mt-1 text-sm font-medium text-ink">{p.milestone}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone/60">
          <div className="h-full rounded-full bg-gradient-to-r from-coral via-indigo to-teal transition-[width] duration-700" style={{ width: `${Math.max(p.pct, 4)}%` }} />
        </div>
      </div>
      <ul className="divide-y divide-stone/60">
        {RESEARCH_TEAM.map((r) => {
          const st = domainStatus(session, r.id);
          return (
            <li key={r.id} className="flex items-start gap-3 px-5 py-3">
              <ResearcherAvatar id={r.id} size={34} working={st.active} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: researcherColor(r.id).ink }}>
                  {r.title}
                </p>
                <p className="text-sm text-ink/85">{st.headline}</p>
                {st.lines[st.lines.length - 1] && <p className="mt-0.5 line-clamp-2 text-xs text-navy/60">{st.lines[st.lines.length - 1]}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {top.length > 0 && (
        <div className="border-t border-stone/70 bg-warmbg/50 px-5 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-navy/60">Top findings so far</p>
          <ol className="mt-1.5 space-y-1 text-sm text-ink/85">
            {top.map((f, i) => (
              <li key={f.id} className="flex gap-2">
                <span className="font-semibold text-indigo">{i + 1}.</span>
                <span className="line-clamp-2">
                  <Inline text={f.statement} />
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="px-5 py-3">
        <Link href={top.length ? `${href}#top` : href} className="btn-ghost w-full justify-center">
          {complete ? "See the investigation →" : "Open the research room →"}
        </Link>
      </div>
    </div>
  );
}
