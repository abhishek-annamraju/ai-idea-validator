"use client";

import { GiveFeedback } from "@/components/Feedback";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Companion, CompanionSay, Nex } from "@/components/Companion";
import { RotatingWord } from "@/components/RotatingWord";
import { EvidencePill, Eyebrow } from "@/components/atoms";
import { useIdeaStore, orderedIdeas } from "@/lib/store";
import { useHydrated } from "@/lib/useHydrated";
import { recommendNext } from "@/lib/recommend";
import { computeConfidence, biggestUncertainty } from "@/lib/evidenceEngine";
import { callName } from "@/lib/personas";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { AccountChip } from "@/components/AccountChip";
import { DeleteIdea } from "@/components/DeleteIdea";
import { token } from "@/lib/palette";
import type { Idea } from "@/lib/types";

const JOURNEY_TOKENS = ["amber", "indigo", "teal", "terracotta", "moss"];

const JOURNEY: [string, string, string][] = [
  ["💡", "I have an idea.", "You bring a thought, however rough."],
  ["🧑‍🤝‍🧑", "Let me tell someone.", "You choose who to talk to."],
  ["🔍", "I discovered something.", "Evidence, assumptions, unknowns surface."],
  ["🧭", "Who should I talk to next?", "I follow the biggest uncertainty."],
  ["🎯", "Now I know what to test.", "You leave with a real next action."],
];

export default function HomePage() {
  const router = useRouter();
  const hydrated = useHydrated();
  const ideas = useIdeaStore((s) => (hydrated ? orderedIdeas(s) : []));

  return (
    <main className="relative min-h-dvh">
      <SceneBackdrop
        src="/scenes/living-room-blur.webp"
        overlay="bg-gradient-to-b from-warmbg/70 via-warmbg/85 to-warmbg"
      />
      <div className="relative z-10 mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Companion size={34} />
            <span className="font-display text-lg font-semibold tracking-tight">Nex</span>
          </div>
          <div className="flex items-center gap-1">
            <GiveFeedback className="mr-1" />
            <Link href="/need" className="btn hidden border border-amber/60 bg-amber-soft text-[#7A5418] shadow-card hover:bg-amber/30 sm:inline-flex">
              ▶ Why do you need this?
            </Link>
            <AccountChip />
            <Link href="/new" className="btn-primary">
              New idea
            </Link>
          </div>
        </header>

        {/* Hero */}
        <section className="mt-8 grid items-center gap-10 lg:mt-10 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
          <div className="animate-risein">
            <div className="mb-6 flex items-start gap-4">
              <Companion size={72} state="idle" />
              <div className="pt-2">
                <p className="font-display text-xl text-ink">Hey. Got an idea?</p>
                <div className="mt-1 text-sm">
                  <CompanionSay
                    lines={[
                      "Tell me what's on your mind. It doesn't have to be well formed.",
                      "I'm not here to grade it. I'm here to investigate it.",
                      "Say it out loud, or type it. I'll start making sense of it.",
                    ]}
                  />
                </div>
              </div>
            </div>

            <h1 className="font-display font-semibold tracking-tight text-ink">
              {/* The word we're rejecting: small, struck out. The verbs we mean: huge. */}
              <span className="block text-2xl text-navy/40 sm:text-3xl">
                <span className="line-through decoration-coral decoration-[3px]">Validate</span>
              </span>
              <RotatingWord
                className="!grid w-fit text-[3.6rem] leading-[1.02] text-indigo sm:text-7xl xl:text-8xl"
                words={["Discuss", "Investigate", "Improve", "Iterate"]}
              />
              <span className="block text-[2.6rem] leading-[1.05] sm:text-6xl">your ideas.</span>
            </h1>

            <p className="mt-5 max-w-lg text-lg text-ink/75 text-balance">
              Take an idea from a vague thought to a clearer, evidence-backed understanding, and a
              concrete next thing to actually test. Don&apos;t validate it.{" "}
              <span className="font-medium text-ink">Investigate it.</span>
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={() => router.push("/new?via=speak")} className="btn-primary !px-6 !py-3 text-base">
                <span aria-hidden>🎙️</span> Speak
              </button>
              <button onClick={() => router.push("/new?via=type")} className="btn-ghost !px-6 !py-3 text-base">
                <span aria-hidden>⌨️</span> Type
              </button>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link href="/need" className="inline-flex items-center gap-3 rounded-full bg-gradient-to-r from-amber via-[#E8905A] to-coral px-5 py-3 text-base font-semibold text-ink shadow-[0_8px_30px_-6px_rgba(217,108,95,0.65)] ring-2 ring-amber/40 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_36px_-6px_rgba(217,108,95,0.8)]">
                <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-ink/85 text-sm text-amber">
                  ▶
                </span>
                <span className="text-left leading-tight">
                  Why do you need this?
                  <span className="block text-xs font-medium text-ink/70">Chat vs. tools vs. an investigation, in 2 minutes</span>
                </span>
              </Link>
              {ideas.length > 0 && (
                <a href="#ideas" className="btn-quiet">
                  Existing ideas ({ideas.length})
                </a>
              )}
            </div>
          </div>

          <HeroScene />
        </section>

        {/* The journey, left to right */}
        <section aria-labelledby="journey-title" className="mt-14">
          <h2 id="journey-title" className="label-eyebrow">
            The journey
          </h2>
          <ol className="relative mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {JOURNEY.map(([emoji, title, sub], i) => (
              <li
                key={title}
                className="card relative flex gap-3 p-4 lg:flex-col lg:gap-2"
                style={{ animationDelay: `${i * 0.06}s` }}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg"
                    style={{ backgroundColor: token(JOURNEY_TOKENS[i]).soft }}
                    aria-hidden
                  >
                    {emoji}
                  </span>
                  <span className="hidden font-mono text-xs text-navy/40 lg:inline">0{i + 1}</span>
                </div>
                <div>
                  <p className="font-medium leading-snug text-ink">{title}</p>
                  <p className="text-sm text-navy/65">{sub}</p>
                </div>
                {i < JOURNEY.length - 1 && (
                  <span aria-hidden className="absolute -right-2.5 top-1/2 z-10 hidden -translate-y-1/2 text-navy/30 lg:block">
                    →
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>

        {/* Existing ideas / continue */}
        <section id="ideas" className="mt-12 scroll-mt-8">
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

/** Kai and Maya at your door: the first thing that happens once you share an idea. */
function HeroScene() {
  return (
    <figure className="relative animate-risein" style={{ animationDelay: "0.1s" }}>
      <div className="relative overflow-hidden rounded-[2rem] shadow-lift ring-1 ring-white/60">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/scenes/arrival.webp"
          alt="Kai waving hello and Maya holding flowers and a box, at your front door at sunset"
          className="aspect-[6/5] w-full object-cover object-[45%_30%] lg:aspect-[5/4]"
        />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-charcoal/55 to-transparent" />
        <figcaption className="absolute bottom-4 left-5 right-5 text-sm text-paper/95 sm:bottom-5">
          <span className="font-semibold">First up:</span> your buddies Kai (a chef) and Maya (an analyst) come over
          to hear it.
        </figcaption>
      </div>
      {/* What they're saying as the door opens */}
      <Bubble className="left-2 top-[38%] sm:-left-4 sm:top-[40%]" delay="0.5s" who="Kai" tokenName="indigo">
        Heard you&apos;ve got an idea 👀
      </Bubble>
      <Bubble className="right-2 top-[50%] sm:-right-4 sm:top-[5%]" delay="1.1s" who="Maya" tokenName="terracotta">
        We brought snacks. And questions. 🌸
      </Bubble>
      <div
        className="absolute -bottom-5 -left-3 hidden animate-pop items-center gap-2 rounded-full bg-paper py-1 pl-1 pr-4 text-sm text-navy/75 shadow-lift sm:flex"
        style={{ animationDelay: "1.7s" }}
      >
        <Nex size={40} emotion="nerd" float={false} />
        Nex takes the notes 📝
      </div>
    </figure>
  );
}

function Bubble({
  children,
  className,
  delay,
  who,
  tokenName,
}: {
  children: React.ReactNode;
  className: string;
  delay: string;
  who: string;
  tokenName: string;
}) {
  const t = token(tokenName);
  return (
    <p
      className={`absolute max-w-[48%] animate-pop rounded-2xl border-2 bg-paper px-3 py-1.5 text-xs text-ink shadow-lift sm:max-w-[62%] sm:px-3.5 sm:py-2 sm:text-base ${className}`}
      style={{ animationDelay: delay, borderColor: t.base }}
    >
      <span className="block text-[10px] font-semibold uppercase tracking-wide" style={{ color: t.ink }}>
        {who}
      </span>
      {children}
    </p>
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
    <div className="relative">
    <div className="absolute right-3 top-3 z-10">
      <DeleteIdea idea={idea} />
    </div>
    <Link
      href={`/idea/${idea.id}`}
      className="card group flex h-full flex-col gap-4 p-6 pr-14 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift"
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
    </div>
  );
}
