"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { personasForMode, type PersonaDefinition } from "@/lib/personas";
import { CAST_BY_ID, buddySprite } from "@/lib/buddies";
import { recommendNext, researchState, visitedPersonaIds, type ResearchState } from "@/lib/recommend";
import { biggestUncertainty } from "@/lib/evidenceEngine";
import { isNexEmotion, nexPoseFor } from "@/lib/nex";
import { useIdeaStore } from "@/lib/store";
import { nexSuggest } from "@/lib/client";
import { callName } from "@/lib/personas";
import type { Idea } from "@/lib/types";
import { personaIdOf, titleOf } from "@/lib/investigators";
import { token } from "@/lib/palette";
import { Nex } from "@/components/Companion";

/**
 * Who to talk to next. Nex recommends based on the biggest current uncertainty
 * (and always starts you with your close buddies), but never forces a path. To avoid
 * overwhelming a new user, only a few perspectives show at first — the rest
 * unlock behind "meet everyone".
 */
/** Always in the list, never tucked behind "Meet everyone": the Investor Team and the Potential Cofounders. */
const ALWAYS_SHOWN = ["investors", "cofounder"];

export function PersonaChooser({ idea }: { idea: Idea }) {
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(false);
  const rec = recommendNext(idea);
  const all = personasForMode(idea.mode);
  const visited = visitedPersonaIds(idea);
  const investigators = Object.values(useIdeaStore((s) => s.investigators)).sort((a, b) => b.updatedAt - a.updatedAt);

  // Nex's nudge is written by Claude and cached for this exact situation.
  const setNexNote = useIdeaStore((s) => s.setNexNote);
  const ended = idea.conversations.filter((c) => c.endedAt);
  const research = researchState(idea);
  const noteKey = `${rec.primary.id}|${ended.length}|${rec.uncertaintyLabel}|${research}`;
  const cached = idea.nexNote?.key === noteKey ? idea.nexNote.text : null;
  // Nex's face fits the moment (Claude picks one with the nudge; otherwise, from where the idea is).
  const pose =
    (idea.nexNote?.key === noteKey && isNexEmotion(idea.nexNote.emotion) ? idea.nexNote.emotion : null) ??
    nexPoseFor({ ended: ended.length, research, next: rec.primary.id, state: idea.dimensions[biggestUncertainty(idea).dimension].state });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    setFailed(false);
    nexSuggest({
      headline: idea.structure.headline,
      pitch: idea.rawInput,
      next: { name: callName(rec.primary), role: rec.primary.role },
      uncertainty: rec.uncertaintyLabel,
      reason: rec.reason,
      conversations: ended.length,
      lastAfter: ended[ended.length - 1]?.result?.after,
    })
      .then((r) => {
        if (!cancelled && r.text) setNexNote(idea.id, { key: noteKey, text: r.text, emotion: r.emotion });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteKey, cached]);
  const nexText = cached ?? (failed ? rec.reason : null);

  // Anyone you've already seen moves down the list (in the usual order otherwise).
  const others = all.filter((p) => p.id !== rec.primary.id).sort((a, b) => Number(visited.has(a.id)) - Number(visited.has(b.id)));
  // Always in view: the first few, plus the Investor Team and the Potential Cofounders.
  const curated = others.filter((p, i) => i < 3 || ALWAYS_SHOWN.includes(p.id));
  // Behind "Meet everyone": the rest, and the investigators you create yourself.
  const more = others.filter((p) => !curated.includes(p));

  return (
    <div className="space-y-5">
      {/* Nex's recommendation */}
      <div className="card overflow-hidden">
        <div className="flex items-start gap-3 border-b border-stone/70 bg-warmbg/60 p-5">
          <Nex size={56} emotion={nexText ? pose : "think"} />
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="label-eyebrow">Nex suggests</p>
            {nexText ? (
              <p key={nexText} className="mt-1 animate-risein text-ink/85">
                {nexText}
              </p>
            ) : (
              <div className="mt-2 space-y-2" aria-label="Nex is thinking">
                <div className="h-3 w-11/12 animate-pulse rounded-full bg-stone/70" />
                <div className="h-3 w-2/3 animate-pulse rounded-full bg-stone/70" />
              </div>
            )}
          </div>
        </div>
        <div className="p-5">
          <PersonaRow persona={rec.primary} ideaId={idea.id} recommended visited={visited.has(rec.primary.id)} research={research} />
        </div>
      </div>

      {/* Everyone else: tucked away until you ask */}
      <div>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="other-perspectives"
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-stone/70 bg-paper/80 px-4 py-3 text-left shadow-card backdrop-blur transition-colors hover:bg-paper"
        >
          <span className="label-eyebrow">…or talk to someone else. You choose.</span>
          <span aria-hidden className={`text-navy/50 transition-transform ${open ? "rotate-180" : ""}`}>
            ⌄
          </span>
        </button>
        {open && (
          <div id="other-perspectives" className="mt-3 animate-risein">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {curated.map((p) => (
                <PersonaRow key={p.id} persona={p} ideaId={idea.id} visited={visited.has(p.id)} research={research} />
              ))}
            </div>
            <button
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              aria-controls="everyone-else"
              className={`group mt-4 flex w-full items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition-all duration-200 ${
                showAll ? "border-stone bg-paper/80 hover:bg-paper" : "border-indigo/40 bg-indigo-soft/80 shadow-card hover:-translate-y-0.5 hover:border-indigo hover:shadow-lift"
              }`}
            >
              {!showAll && (
                <span aria-hidden className="flex shrink-0 -space-x-2">
                  {more.slice(0, 3).map((p) => (
                    <span key={p.id} className="grid h-9 w-9 place-items-center overflow-hidden rounded-full text-base ring-2 ring-paper" style={{ backgroundColor: token(p.token).soft }}>
                      {p.cast?.length ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={buddySprite(p.cast[0], CAST_BY_ID[p.cast[0]]?.moods.greeting)} alt="" className="h-full w-full object-cover object-top" />
                      ) : (
                        p.emoji
                      )}
                    </span>
                  ))}
                  <span className="h-9 w-9 overflow-hidden rounded-full bg-teal-soft ring-2 ring-paper">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={buddySprite("nox", "idea")} alt="" className="h-full w-full object-cover object-top" />
                  </span>
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-indigo-deep">{showAll ? "Show fewer" : "Meet everyone"}</span>
                {!showAll && (
                  <span className="block text-sm text-navy/70">
                    {more.length > 0 ? `${more.length} more perspective${more.length > 1 ? "s" : ""}, ` : ""}
                    {investigators.length ? `your ${investigators.length} investigator${investigators.length > 1 ? "s" : ""}, ` : ""}
                    and create your own investigator
                  </span>
                )}
              </span>
              <span aria-hidden className={`shrink-0 text-lg text-indigo transition-transform ${showAll ? "rotate-180" : "group-hover:translate-x-0.5"}`}>
                {showAll ? "⌃" : "→"}
              </span>
            </button>
            {showAll && (
              <div id="everyone-else" className="mt-3 grid animate-risein gap-3 sm:grid-cols-2 lg:grid-cols-1">
                {more.map((p) => (
                  <PersonaRow key={p.id} persona={p} ideaId={idea.id} visited={visited.has(p.id)} research={research} />
                ))}
                {investigators.map((inv) => (
                  <Link
                    key={inv.id}
                    href={`/idea/${idea.id}/talk/${personaIdOf(inv)}`}
                    className="flex items-center gap-3 rounded-2xl border border-teal/30 bg-paper/90 p-4 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <span className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-teal-soft" aria-hidden>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={buddySprite("nox", "wink")} alt="" className="h-full w-full object-cover object-top" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2">
                        <span className="font-medium leading-tight text-ink">{inv.who.name || "Nox"}</span>
                        <span className="chip bg-teal-soft text-[#276B68]">✨ Yours</span>
                      </span>
                      <span className="line-clamp-1 block text-sm text-navy/65">{titleOf(inv)}</span>
                    </span>
                  </Link>
                ))}
                <CreateYourOwnRow ideaId={idea.id} />
              </div>
            )}
          </div>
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
  research = "none",
}: {
  persona: PersonaDefinition;
  ideaId: string;
  recommended?: boolean;
  visited?: boolean;
  research?: ResearchState;
}) {
  const t = token(persona.token);
  // The research team's room: step back in while they work; their investigation once it's done.
  const room = persona.id === "researcher" && research !== "none";
  const role = room ? (research === "active" ? "At work on your idea right now. Step back into their room." : "Their investigation is in: findings, sources and what's still open.") : persona.role;
  const cta = room ? (research === "active" ? "Step back in →" : "See the investigation →") : recommended ? "Let's go →" : "Enter →";
  return (
    <Link
      href={`/idea/${ideaId}/talk/${persona.id}`}
      className={`group flex items-center gap-3 rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card ${
        recommended ? "border-indigo/40 bg-indigo-soft/40" : "border-stone bg-paper"
      }`}
    >
      {persona.cast?.length ? (
        // A group: show everyone you'll be talking to.
        <div className={`flex shrink-0 ${persona.cast.length >= 4 ? "-space-x-4" : "-space-x-3"}`} aria-hidden>
          {persona.cast.map((id, i) => (
            <div
              key={id}
              className={`${persona.cast!.length >= 4 ? "h-9 w-9" : "h-11 w-11"} overflow-hidden rounded-full ring-2 ring-paper`}
              style={{ backgroundColor: t.soft, zIndex: persona.cast!.length - i }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={buddySprite(id, CAST_BY_ID[id]?.moods.greeting)} alt="" className="h-full w-full object-cover object-top" />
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
        <p className="line-clamp-2 text-sm text-navy/65">{role}</p>
      </div>
      <span
        className="shrink-0 text-sm font-medium opacity-0 transition-opacity group-hover:opacity-100"
        style={{ color: t.ink }}
        aria-hidden
      >
        {cta}
      </span>
    </Link>
  );
}

/** Last in the list: your own investigator (coming soon). */
function CreateYourOwnRow({ ideaId }: { ideaId: string }) {
  return (
    <Link
      href={`/investigators/new?idea=${ideaId}`}
      className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-teal/50 bg-teal-soft/30 p-4 transition-all hover:-translate-y-0.5 hover:border-teal hover:shadow-card"
    >
      <span className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-teal-soft" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={buddySprite("nox", "idea")} alt="" className="h-full w-full object-cover object-top" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium leading-tight text-ink">✨ Create your own investigator</span>
        <span className="line-clamp-2 block text-sm text-navy/65">Pick who you need to hear from: their expertise, their mission, how hard they challenge you. They join with everything learned so far.</span>
      </span>
    </Link>
  );
}
