"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CAST_BY_ID, buddySprite } from "@/lib/buddies";
import { personasForMode, type PersonaDefinition } from "@/lib/personas";
import { pickerOrder, type Exploration } from "@/lib/recommend";
import { token } from "@/lib/palette";
import type { Idea } from "@/lib/types";

const STATUS: Record<Exploration, { label: string; className: string }> = {
  new: { label: "Not explored yet", className: "bg-indigo-soft text-indigo-deep" },
  visited: { label: "Visited", className: "bg-amber-soft text-[#7A5418]" },
  discussed: { label: "Discussed", className: "bg-stone/70 text-navy/60" },
};

function Faces({ persona }: { persona: PersonaDefinition }) {
  const t = token(persona.token);
  if (!persona.cast?.length)
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl" style={{ backgroundColor: t.soft }} aria-hidden>
        {persona.emoji}
      </span>
    );
  const many = persona.cast.length >= 3;
  return (
    <span className={`flex shrink-0 ${many ? "-space-x-4" : "-space-x-3"}`} aria-hidden>
      {persona.cast.map((id, i) => (
        <span key={id} className={`${many ? "h-10 w-10" : "h-12 w-12"} overflow-hidden rounded-full ring-2 ring-paper`} style={{ backgroundColor: t.soft, zIndex: persona.cast!.length - i }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={buddySprite(id, CAST_BY_ID[id]?.moods.greeting)} alt="" className="h-full w-full object-cover object-top" />
        </span>
      ))}
    </span>
  );
}

/**
 * "Talk to someone else": everyone you could see next, as cards with a short
 * description. The ones you haven't explored come first (Nex's pick on top),
 * then the ones you've visited, and the ones you've talked it through with last.
 */
export function PeoplePicker({ idea, current, onClose }: { idea: Idea; current?: string; onClose: () => void }) {
  const people = pickerOrder(idea, personasForMode(idea.mode), current);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-charcoal/50 p-3 backdrop-blur-sm sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Who would you like to talk to?"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-5xl animate-risein flex-col overflow-hidden rounded-3xl bg-paper shadow-lift"
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone/60 px-5 py-4 sm:px-6">
          <div>
            <p className="label-eyebrow">Talk to someone else</p>
            <h2 className="font-display text-2xl font-semibold text-ink">Who would you like to talk to?</h2>
            <p className="text-sm text-navy/60">Not explored yet first, then the people you&apos;ve visited, then the ones you&apos;ve talked it through with.</p>
          </div>
          <button onClick={onClose} className="btn-quiet !px-3 !py-1.5 text-sm" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="scroll-slim grid flex-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
          {people.map(({ persona, status, suggested }) => {
            const t = token(persona.token);
            return (
              <Link
                key={persona.id}
                href={`/idea/${idea.id}/talk/${persona.id}`}
                className={`group flex flex-col gap-2 rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card ${
                  suggested ? "border-indigo/50 bg-indigo-soft/40" : status === "discussed" ? "border-stone bg-warmbg/40" : "border-stone bg-paper"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Faces persona={persona} />
                  <div className="min-w-0">
                    <p className="font-semibold leading-tight text-ink">{persona.name}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {suggested && <span className="chip bg-indigo text-paper">Nex suggests</span>}
                      <span className={`chip ${STATUS[status].className}`}>{STATUS[status].label}</span>
                    </div>
                  </div>
                </div>
                <p className="line-clamp-2 text-sm text-navy/75">{persona.role}</p>
                <p className="line-clamp-2 text-xs italic text-navy/55">&ldquo;{persona.lens}&rdquo;</p>
                <span className="mt-auto text-sm font-medium opacity-70 transition-opacity group-hover:opacity-100" style={{ color: t.ink }}>
                  {status === "discussed" ? "Go back →" : status === "visited" ? "Continue →" : "Meet them →"}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
