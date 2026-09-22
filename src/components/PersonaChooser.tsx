"use client";

import Link from "next/link";
import { personasForMode, type PersonaDefinition } from "@/lib/personas";
import { recommendNext } from "@/lib/recommend";
import type { Idea } from "@/lib/types";
import { token } from "@/lib/palette";
import { Companion } from "@/components/Companion";

/**
 * Who to talk to next. The system recommends based on the biggest current
 * uncertainty but never forces a path — every persona is one tap away and the
 * user always chooses.
 */
export function PersonaChooser({ idea }: { idea: Idea }) {
  const rec = recommendNext(idea);
  const all = personasForMode(idea.mode);
  const visited = new Set(idea.personasVisited);

  return (
    <div className="space-y-5">
      {/* Recommendation */}
      <div className="card overflow-hidden">
        <div className="flex items-start gap-4 border-b border-stone/70 bg-warmbg/60 p-5">
          <Companion size={52} state="thinking" />
          <div>
            <p className="label-eyebrow">The investigator suggests</p>
            <p className="mt-1 text-ink/85">
              The biggest remaining uncertainty is{" "}
              <span className="font-semibold text-ink">
                {rec.uncertaintyLabel.toLowerCase()}
              </span>
              . {rec.reason}
            </p>
          </div>
        </div>
        <div className="p-5">
          <PersonaRow persona={rec.primary} ideaId={idea.id} recommended visited={visited.has(rec.primary.id)} />
        </div>
      </div>

      {/* Everyone else */}
      <div>
        <p className="label-eyebrow mb-3">…or talk to anyone. You choose.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {all
            .filter((p) => p.id !== rec.primary.id)
            .map((p) => (
              <PersonaRow key={p.id} persona={p} ideaId={idea.id} visited={visited.has(p.id)} />
            ))}
        </div>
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
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl"
        style={{ backgroundColor: t.soft }}
        aria-hidden
      >
        {persona.emoji}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <p className="font-medium leading-tight text-ink">{persona.name}</p>
          {persona.simulated && (
            <span className="chip bg-terracotta-soft text-terracotta">simulated</span>
          )}
          {visited && (
            <span className="chip bg-stone text-navy/60">visited</span>
          )}
        </div>
        <p className="truncate text-sm text-navy/65">{persona.role}</p>
      </div>
      <span
        className="shrink-0 text-sm font-medium opacity-0 transition-opacity group-hover:opacity-100"
        style={{ color: t.ink }}
        aria-hidden
      >
        Enter →
      </span>
    </Link>
  );
}
