"use client";

import { Inline } from "@/components/ChatBits";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Companion } from "@/components/Companion";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { ObservatoryPhone } from "@/components/ObservatoryPhone";
import { BackLink, ModeBadge } from "@/components/atoms";
import { ObservatoryGraph } from "@/components/ObservatoryGraph";
import { ConfidenceMap } from "@/components/ConfidenceMap";
import { StructuredIdeaPanel } from "@/components/StructuredIdeaPanel";
import { PersonaChooser } from "@/components/PersonaChooser";
import { JourneyTrail } from "@/components/JourneyTrail";
import { EvidenceLedger, OpenQuestions } from "@/components/KnowledgePanels";
import { MetricsPanel, ExperimentsPanel } from "@/components/IdeaMeta";
import { useIdea } from "@/lib/store";
import { useHydrated } from "@/lib/useHydrated";

type Tab = "map" | "knowledge" | "journey";

export default function ObservatoryPage() {
  const params = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const idea = useIdea(params.id);
  const [tab, setTab] = useState<Tab>("map");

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
            It may live on another device — ideas are stored locally in your
            browser for privacy.
          </p>
          <Link href="/" className="btn-primary mt-5">
            Back home
          </Link>
        </div>
      </main>
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "map", label: "Observatory" },
    { id: "journey", label: "Journey" },
    { id: "knowledge", label: "What I know so far" },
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
            <ModeBadge mode={idea.mode} />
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
          {/* Main column */}
          <div className="min-w-0">
            <div className="mb-5 flex gap-1 rounded-full border border-stone bg-paper p-1 shadow-card">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`btn flex-1 !px-3 !py-2 text-sm ${
                    tab === t.id ? "bg-ink text-paper" : "text-navy/70 hover:bg-stone/50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === "map" && (
              <div className="space-y-6">
                <ObservatoryGraph idea={idea} />
                {/* The full reading from when you started, kept here rather than up front */}
                <details className="group">
                  <summary className="card flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 marker:hidden hover:shadow-lift [&::-webkit-details-marker]:hidden">
                    <span>
                      <span className="label-eyebrow block">📖 How I read your idea</span>
                      <span className="text-sm text-navy/65">
                        Who it might help, why it matters to you, what you might be assuming, and the open questions.
                      </span>
                    </span>
                    <span aria-hidden className="text-navy/50 transition-transform group-open:rotate-180">
                      ⌄
                    </span>
                  </summary>
                  <div className="mt-3">
                    <StructuredIdeaPanel
                      structure={idea.structure}
                      assumptions={idea.assumptions.filter((a) => !a.tested).map((a) => a.statement)}
                      unknowns={idea.unknowns.filter((u) => !u.resolved).map((u) => u.question)}
                    />
                  </div>
                </details>
              </div>
            )}
            {tab === "knowledge" && (
              <div className="space-y-6">
                <ConfidenceMap idea={idea} />
                <EvidenceLedger idea={idea} />
                <OpenQuestions idea={idea} />
              </div>
            )}
            {tab === "journey" && (
              <div className="space-y-6">
                <JourneyTrail idea={idea} />
                <ExperimentsPanel idea={idea} />
              </div>
            )}
          </div>

          {/* Right rail */}
          <div className="min-w-0 space-y-6">
            <PersonaChooser idea={idea} />
            <MetricsPanel idea={idea} />
          </div>
        </div>
      </div>
      {/* your phone, resting on the desk */}
      <ObservatoryPhone idea={idea} />
    </main>
  );
}
