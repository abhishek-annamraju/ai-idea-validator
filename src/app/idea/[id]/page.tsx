"use client";

import { GiveFeedback } from "@/components/Feedback";
import { Inline } from "@/components/ChatBits";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Companion } from "@/components/Companion";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { ObservatoryPhone } from "@/components/ObservatoryPhone";
import { BackLink, ModeBadge } from "@/components/atoms";
import { ObservatoryGraph } from "@/components/ObservatoryGraph";
import { ConfidenceMap } from "@/components/ConfidenceMap";
import { StructuredTab } from "@/components/StructuredTab";
import { DocumentsPanel } from "@/components/Attach";
import { MyNotes, NotesSection } from "@/components/Notes";
import { PersonaChooser } from "@/components/PersonaChooser";
import { JourneyTrail } from "@/components/JourneyTrail";
import { EvidenceLedger, OpenQuestions, PitchCard } from "@/components/KnowledgePanels";
import { MetricsPanel, ExperimentsPanel } from "@/components/IdeaMeta";
import { ResearchTeamCard } from "@/components/research/ResearchTeamCard";
import { DeleteIdea } from "@/components/DeleteIdea";
import { useIdea } from "@/lib/store";
import { setUsageTag } from "@/lib/usageTags";
import { observatoryUnlocked } from "@/lib/observatory";
import { buddySprite } from "@/lib/buddies";
import type { DimensionKey, Idea } from "@/lib/types";
import { useHydrated } from "@/lib/useHydrated";
import { useIdeaModel } from "@/lib/useIdeaModel";

type Tab = "map" | "structured" | "knowledge" | "journey";

export default function ObservatoryPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const hydrated = useHydrated();
  const idea = useIdea(params.id);
  const [tab, setTab] = useState<Tab>("map");
  // "Everything Detailed": tapping a part opens the ledger on its evidence.
  const [dim, setDim] = useState<DimensionKey | null>(null);
  const pickDimension = (k: DimensionKey) => {
    setDim(k);
    requestAnimationFrame(() => document.getElementById("ledger")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  // Phone texts and Nex's suggestions here count towards this idea (see /admin).
  const headline = idea?.structure.headline;
  useEffect(() => {
    setUsageTag({ ideaId: params.id, ideaTitle: headline });
  }, [params.id, headline]);

  if (!hydrated) {
    return (
      <main className="paper-grain min-h-dvh">
        <div className="mx-auto max-w-6xl px-5 py-10">
          <div className="h-64 animate-pulse rounded-2xl bg-stone/40" />
        </div>
      </main>
    );
  }

  if (!idea) {
    return (
      <main className="paper-grain grid min-h-dvh place-items-center px-5">
        <div className="card max-w-md p-8 text-center">
          <Companion size={56} />
          <h1 className="mt-3 font-display text-2xl font-semibold text-ink">
            This idea isn&apos;t here.
          </h1>
          <p className="mt-1 text-navy/65">
            It isn&apos;t in your account: it may have been deleted, or it belongs to someone else&apos;s login.
          </p>
          <Link href="/" className="btn-primary mt-5">
            Back home
          </Link>
        </div>
      </main>
    );
  }

  const unlocked = observatoryUnlocked(idea);
  const tabs: { id: Tab; label: string; short?: string }[] = [
    { id: "map", label: "Observatory" },
    { id: "journey", label: "Journey" },
    { id: "structured", label: "Everything in 5 mins", short: "In 5 mins" },
    { id: "knowledge", label: "Everything Detailed", short: "Detailed" },
  ];

  return (
    <main className="relative min-h-dvh">
      {/* Your study at night, blurred right down: atmosphere, not a distraction */}
      <SceneBackdrop
        src="/scenes/study-blur.webp"
        overlay="bg-gradient-to-b from-warmbg/60 via-warmbg/75 to-warmbg/90"
      />
      <div className="relative z-10 mx-auto max-w-7xl px-5 pb-48 pt-6 sm:px-8 lg:px-12">
        <div className="flex items-center justify-between">
          <BackLink href="/">All ideas</BackLink>
          <div className="flex items-center gap-2">
            <GiveFeedback idea={{ id: idea.id, title: idea.structure.headline }} />
            <MyNotes idea={idea} />
            <ModeBadge mode={idea.mode} />
            <DeleteIdea idea={idea} variant="text" onDeleted={() => router.push("/")} />
          </div>
        </div>

        {/* Header */}
        <header className="mt-4 flex items-start gap-3 sm:gap-4">
          <Companion size={64} />
          <div className="min-w-0 flex-1">
            <p className="label-eyebrow capitalize">{idea.status} · the observatory</p>
            <h1 className="font-display text-2xl font-semibold leading-tight text-ink sm:text-4xl">
              {idea.structure.headline}
            </h1>
            <p className="mt-1 max-w-2xl text-navy/70 [&_strong]:text-ink">
              <Inline text={idea.structure.understanding} />
            </p>
          </div>
        </header>

        {idea.nextAction && (
          <div className="mt-5 rounded-2xl border border-moss/40 bg-moss-soft/60 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-moss">
              🎯 Your next action
            </p>
            <p className="mt-0.5 text-ink/90">{idea.nextAction}</p>
          </div>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-8">
          {/* Main column: locked until you've talked it through with your buddies */}
          <div className="min-w-0">
            {!unlocked ? (
              <LockedArena idea={idea} />
            ) : (
            <>
            <div className="mb-5 flex gap-1 rounded-full border border-stone bg-paper p-1 shadow-card">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`btn min-w-0 flex-1 whitespace-nowrap !px-2 !py-2 text-[13px] sm:!px-3 sm:text-sm ${
                    tab === t.id ? "bg-ink text-paper" : "text-navy/70 hover:bg-stone/50"
                  }`}
                >
                  {t.short ? (
                    <>
                      <span className="sm:hidden">{t.short}</span>
                      <span className="hidden sm:inline">{t.label}</span>
                    </>
                  ) : (
                    t.label
                  )}
                </button>
              ))}
            </div>

            {tab === "map" && (
              <div className="space-y-6">
                <ObservatoryGraph idea={idea} />
              </div>
            )}
            {/* Kept current in the background (after each chat or research), whichever tab is open */}
            <StructuredHost idea={idea} show={tab === "structured"} onOpenDetailed={() => setTab("knowledge")} />
            {tab === "knowledge" && (
              <div className="space-y-6">
                <NotesSection idea={idea} />
                <DocumentsPanel idea={idea} />
                <PitchCard idea={idea} />
                <ConfidenceMap idea={idea} onPick={pickDimension} />
                <EvidenceLedger idea={idea} dimension={dim} onDimension={setDim} />
                <OpenQuestions idea={idea} />
              </div>
            )}
            {tab === "journey" && (
              <div className="space-y-6">
                <JourneyTrail idea={idea} />
                <ExperimentsPanel idea={idea} />
              </div>
            )}
            </>
            )}
          </div>

          {/* Right rail */}
          <div className="min-w-0 space-y-6">
            <PersonaChooser idea={idea} />
            {unlocked && <ResearchTeamCard idea={idea} />}
            {unlocked && <MetricsPanel idea={idea} />}
          </div>
        </div>
      </div>
      {/* your phone, resting on the desk */}
      <ObservatoryPhone idea={idea} />
    </main>
  );
}

/** The Structured tab, and the model behind it, which refreshes itself as evidence arrives. */
function StructuredHost({ idea, show, onOpenDetailed }: { idea: Idea; show: boolean; onOpenDetailed: () => void }) {
  const { model, live, pending, refresh } = useIdeaModel(idea);
  return show ? <StructuredTab idea={idea} model={model} live={live} pending={pending} onRefresh={refresh} onOpenDetailed={onOpenDetailed} /> : null;
}

/**
 * Before the first conversation the arena stays shut: a hazy glimpse of the map
 * behind a single, obvious next step, so your eyes go to one place.
 */
function LockedArena({ idea }: { idea: Idea }) {
  return (
    <div className="grid overflow-hidden rounded-3xl">
      {/* the map, out of focus and out of reach (both layers share one grid cell) */}
      <div
        aria-hidden
        ref={(el) => el?.setAttribute("inert", "")}
        className="pointer-events-none select-none opacity-60 blur-[6px] saturate-50 [grid-area:1/1]"
      >
        <ObservatoryGraph idea={idea} />
      </div>
      <div className="flex items-start justify-center bg-gradient-to-b [grid-area:1/1] from-warmbg/30 via-warmbg/55 to-warmbg/80 p-4 pt-8 sm:p-8 sm:pt-12">
        <div className="w-full max-w-md animate-risein rounded-3xl border border-stone/70 bg-paper/95 p-6 text-center shadow-lift backdrop-blur sm:p-7">
          <div className="mx-auto flex w-fit -space-x-4" aria-hidden>
            {(["kai", "maya"] as const).map((id, i) => (
              <div key={id} className="h-16 w-16 overflow-hidden rounded-full bg-indigo-soft ring-4 ring-paper" style={{ zIndex: 2 - i }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={buddySprite(id, "wave")} alt="" className="h-full w-full object-cover object-top" />
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-navy/55">🔒 Your Observatory opens soon</p>
          <h2 className="mt-1 font-display text-2xl font-semibold leading-snug text-ink">First, talk it through with Kai &amp; Maya.</h2>
          <p className="mt-2 text-sm text-navy/70">
            They&apos;ve read your idea and they&apos;re on their way. Once you&apos;ve had that chat, this map starts
            filling in with what you actually learned.
          </p>
          <Link href={`/idea/${idea.id}/talk/buddies`} className="btn-primary mt-5 !px-6 !py-3 text-base shadow-lift">
            🛋️ Let them in →
          </Link>
        </div>
      </div>
    </div>
  );
}
