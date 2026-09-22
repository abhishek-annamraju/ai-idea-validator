"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Companion, CompanionSay } from "@/components/Companion";
import { RotatingWord } from "@/components/RotatingWord";
import { EvidencePill, Eyebrow } from "@/components/atoms";
import { useIdeaStore, orderedIdeas } from "@/lib/store";
import { useHydrated } from "@/lib/useHydrated";
import { recommendNext } from "@/lib/recommend";
import { computeConfidence, biggestUncertainty } from "@/lib/evidenceEngine";
import { callName } from "@/lib/personas";
import { buddySprite } from "@/lib/buddies";
import type { Idea } from "@/lib/types";

const JOURNEY: [string, string, string][] = [
  ["💡", "I have an idea.", "You bring a thought, however rough."],
  ["🧑‍🤝‍🧑", "Let me tell someone.", "You choose who to talk to."],
  ["🔍", "I discovered something.", "Evidence, assumptions, unknowns surface."],
  ["🧭", "Who should I talk to next?", "We follow the biggest uncertainty."],
  ["🎯", "Now I know what to test.", "You leave with a real next action."],
];

export default function HomePage() {
  const router = useRouter();
  const hydrated = useHydrated();
  const ideas = useIdeaStore((s) => (hydrated ? orderedIdeas(s) : []));

  return (
    <main className="paper-grain min-h-dvh">
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-6 sm:px-8">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Companion size={34} />
            <span className="font-display text-lg font-semibold tracking-tight">
              Nex
            </span>
          </div>
          <Link href="/new" className="btn-primary">
            New idea
          </Link>
        </header>

        {/* Hero */}
        <section className="mt-8 grid gap-8 lg:mt-12 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-14">
          <div className="animate-risein">
            <div className="mb-6 flex items-start gap-4">
              <Companion size={72} state="idle" />
              <div className="pt-2">
                <p className="font-display text-xl text-ink">Hey. Got an idea?</p>
                <div className="mt-1 text-sm">
                  <CompanionSay
                    lines={[
                      "Tell me what's on your mind. It doesn't have to be well formed.",
                      "We're not here to grade it. We're here to investigate it.",
                      "Say it out loud, or type it. I'll start making sense of it.",
                    ]}
                  />
                </div>
              </div>
            </div>

            <h1 className="font-display text-[2.6rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-6xl">
              <span className="relative mr-2 text-navy/40">
                <span className="line-through decoration-coral decoration-2">
                  Validate
                </span>
              </span>
              <RotatingWord
                className="text-indigo"
                words={["Discuss", "Investigate", "Improve", "Iterate"]}
              />
              <br />
              your ideas.
            </h1>

            <p className="mt-5 max-w-md text-lg text-ink/75 text-balance">
              Take an idea from a vague thought to a clearer, evidence-backed
              understanding — and a concrete next thing to actually test. Don&apos;t
              validate it. <span className="font-medium text-ink">Investigate it.</span>
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                onClick={() => router.push("/new?via=speak")}
                className="btn-primary"
              >
                <span aria-hidden>🎙️</span> Speak
              </button>
              <button
                onClick={() => router.push("/new?via=type")}
                className="btn-ghost"
              >
                <span aria-hidden>⌨️</span> Type
              </button>
              {ideas.length > 0 && (
                <a href="#ideas" className="btn-quiet">
                  Existing ideas ({ideas.length})
                </a>
              )}
            </div>
          </div>

          {/* How it feels */}
          <div className="card animate-risein p-6 sm:p-7">
            <Eyebrow>The journey</Eyebrow>
            <ol className="relative mt-4 space-y-4">
              {/* the thread connecting each step */}
              <span aria-hidden className="absolute bottom-3 left-[15px] top-3 w-px bg-stone" />
              {JOURNEY.map(([emoji, title, sub]) => (
                <li key={title} className="relative flex gap-3">
                  <span
                    className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warmbg text-base ring-4 ring-paper"
                    aria-hidden
                  >
                    {emoji}
                  </span>
                  <div className="pt-0.5">
                    <p className="font-medium leading-snug text-ink">{title}</p>
                    <p className="text-sm text-navy/65">{sub}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex items-center gap-3 rounded-2xl bg-indigo-soft/50 p-3">
              <div className="flex shrink-0 -space-x-3" aria-hidden>
                {["kai", "maya"].map((id, i) => (
                  <div
                    key={id}
                    className="h-11 w-11 overflow-hidden rounded-full bg-paper ring-2 ring-paper"
                    style={{ zIndex: 2 - i }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={buddySprite(id, "wave")} alt="" className="h-full w-full object-cover object-top" />
                  </div>
                ))}
              </div>
              <p className="text-sm text-ink/80">
                <span className="font-medium text-ink">First up:</span> your buddies Kai (a chef) and Maya (an
                analyst) come over to hear it. 🍕
              </p>
            </div>
          </div>
        </section>

        {/* Existing ideas / continue */}
        <section id="ideas" className="mt-14 scroll-mt-8">
          <div className="mb-5 flex items-end justify-between">
            <div>
              <Eyebrow>Your investigations</Eyebrow>
              <h2 className="font-display text-2xl font-semibold text-ink">
                Continue investigating
              </h2>
            </div>
          </div>

          {!hydrated ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <div key={i} className="card h-40 animate-pulse bg-stone/40" />
              ))}
            </div>
          ) : ideas.length === 0 ? (
            <EmptyState />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {ideas.map((idea) => (
                <IdeaCard key={idea.id} idea={idea} />
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function EmptyState() {
  return (
    <div className="card flex flex-col items-center gap-4 p-10 text-center">
      <Companion size={64} state="idle" />
      <div>
        <p className="font-display text-xl text-ink">No investigations yet.</p>
        <p className="mt-1 max-w-sm text-navy/65">
          Every good idea starts as a half-formed thought. Bring me one and
          we&apos;ll start turning it over together.
        </p>
      </div>
      <Link href="/new" className="btn-primary">
        Start your first idea
      </Link>
    </div>
  );
}

function IdeaCard({ idea }: { idea: Idea }) {
  const conf = computeConfidence(idea);
  const rec = recommendNext(idea);
  const unc = biggestUncertainty(idea);
  const persona = rec.primary;
  const recentDiscovery = [...idea.evidence].reverse()[0];

  return (
    <Link
      href={`/idea/${idea.id}`}
      className="card group flex flex-col gap-4 p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs text-navy/55">
            <span aria-hidden>{idea.mode === "hobby" ? "🌱" : idea.mode === "venture" ? "🚀" : "📈"}</span>
            <span className="capitalize">{idea.mode}</span>
            <span aria-hidden>·</span>
            <span className="capitalize">{idea.status}</span>
          </div>
          <h3 className="font-display text-lg font-semibold leading-snug text-ink">
            {idea.structure.headline}
          </h3>
        </div>
      </div>

      <div className="rounded-xl bg-warmbg/70 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">
          Biggest unknown
        </p>
        <p className="mt-0.5 text-sm text-ink/85">{unc.label}</p>
      </div>

      {recentDiscovery && (
        <p className="line-clamp-2 text-sm text-navy/65">
          <span className="font-medium text-ink">Recent:</span> {recentDiscovery.statement}
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 pt-1">
        <div className="text-xs text-navy/60">
          <span className="font-mono text-sm text-ink">{conf.score}%</span> evidence
          confidence · {conf.evidencePoints} points
        </div>
        <span
          className="chip bg-indigo-soft text-indigo-deep group-hover:bg-indigo group-hover:text-white"
          aria-hidden
        >
          {persona.emoji} Talk to {callName(persona)}
        </span>
      </div>
    </Link>
  );
}
