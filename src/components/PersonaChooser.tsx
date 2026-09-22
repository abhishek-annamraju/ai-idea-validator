"use client";

import { useState } from "react";
import Link from "next/link";
import { canonicalPersonaId, personasForMode, type PersonaDefinition } from "@/lib/personas";
import { buddySprite } from "@/lib/buddies";
import { recommendNext } from "@/lib/recommend";
import type { Idea } from "@/lib/types";
import { token } from "@/lib/palette";
import { Nex } from "@/components/Companion";

/**
 * Who to talk to next. Nex recommends based on the biggest current uncertainty
 * (and always starts you with your close buddies), but never forces a path. To avoid
 * overwhelming a new user, only a few perspectives show at first — the rest
 * unlock behind "meet everyone".
 */
export function PersonaChooser({ idea }: { idea: Idea }) {
  const [showAll, setShowAll] = useState(false);
  const rec = recommendNext(idea);
  const all = personasForMode(idea.mode);
  const visited = new Set(idea.personasVisited.map(canonicalPersonaId));

  const others = all.filter((p) => p.id !== rec.primary.id);
  const curated = others.slice(0, 3);
  const shown = showAll ? others : curated;

  return (
    <div className="space-y-5">
      {/* Nex's recommendation */}
      <div className="card overflow-hidden">
        <div className="flex items-start gap-3 border-b border-stone/70 bg-warmbg/60 p-5">
          <Nex size={52} emotion="idea" />
          <div>
            <p className="label-eyebrow">Nex suggests</p>
            <p className="mt-1 text-ink/85">
              {rec.reason}
            </p>
          </div>
        </div>
        <div className="p-5">
          <PersonaRow persona={rec.primary} ideaId={idea.id} recommended visited={visited.has(rec.primary.id)} />
        </div>
      </div>

      {/* Everyone else — collapsed by default */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <p className="label-eyebrow">…or talk to someone else. You choose.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((p) => (
            <PersonaRow key={p.id} persona={p} ideaId={idea.id} visited={visited.has(p.id)} />
          ))}
        </div>
        {others.length > curated.length && (
          <button
            onClick={() => setShowAll((v) => !v)}
            className="btn-quiet mt-3 w-full justify-center"
          >
            {showAll
              ? "Show fewer"
              : `Meet everyone — ${others.length - curated.length} more perspective${others.length - curated.length > 1 ? "s" : ""} →`}
          </button>
        )}
      </div>
    </div>
  );
}

function PersonaRow({
  persona,
  ideaId,
  recommended,
  visited,
}: {
  persona: PersonaDefinition;
  ideaId: string;
  recommended?: boolean;
  visited?: boolean;
}) {
  const t = token(persona.token);
  return (
    <Link
      href={`/idea/${ideaId}/talk/${persona.id}`}
      className={`group flex items-center gap-3 rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card ${
        recommended ? "border-indigo/40 bg-indigo-soft/40" : "border-stone bg-paper"
      }`}
    >
      {persona.cast?.length ? (
        // A group: show everyone you'll be talking to.
        <div className="flex shrink-0 -space-x-3" aria-hidden>
          {persona.cast.map((id, i) => (
            <div
              key={id}
              className="h-11 w-11 overflow-hidden rounded-full ring-2 ring-paper"
              style={{ backgroundColor: t.soft, zIndex: persona.cast!.length - i }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={buddySprite(id, "wave")} alt="" className="h-full w-full object-cover object-top" />
            </div>
          ))}
        </div>
      ) : (
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl"
          style={{ backgroundColor: t.soft }}
          aria-hidden
        >
          {persona.emoji}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <p className="font-medium leading-tight text-ink">{persona.name}</p>
          {persona.simulated && (
            <span className="chip bg-terracotta-soft text-terracotta">simulated</span>
          )}
          {visited && <span className="chip bg-stone text-navy/60">visited</span>}
        </div>
        <p className="truncate text-sm text-navy/65">{persona.role}</p>
      </div>
      <span
        className="shrink-0 text-sm font-medium opacity-0 transition-opacity group-hover:opacity-100"
        style={{ color: t.ink }}
        aria-hidden
      >
        {recommended ? "Let's go →" : "Enter →"}
      </span>
    </Link>
  );
}
