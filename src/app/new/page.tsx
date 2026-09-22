"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Companion, Nex } from "@/components/Companion";
import { BackLink, Eyebrow } from "@/components/atoms";
import { StructuredIdeaPanel } from "@/components/StructuredIdeaPanel";
import { useSpeech } from "@/lib/useSpeech";
import { useIdeaStore } from "@/lib/store";
import { structureIdeaRemote, type StructureResponse } from "@/lib/client";
import { detectPii, summarizePii } from "@/lib/pii";
import type { Mode } from "@/lib/types";

const MODES: {
  mode: Mode;
  emoji: string;
  title: string;
  blurb: string;
  feel: string;
  token: string;
  early?: boolean;
}[] = [
  {
    mode: "hobby",
    emoji: "🌱",
    title: "Hobby idea",
    blurb: "Something you're curious about.",
    feel: "Let's explore this idea together.",
    token: "#648C72",
  },
  {
    mode: "venture",
    emoji: "🚀",
    title: "Venture idea",
    blurb: "Something you might build into a business.",
    feel: "Let's investigate this properly before I commit.",
    token: "#6257D9",
  },
  {
    mode: "growth",
    emoji: "📈",
    title: "Growth idea",
    blurb: "Something you want to improve, expand, or transform.",
    feel: "Let's find the leverage worth pursuing.",
    token: "#E5A84B",
    early: true,
  },
];

type Phase = "write" | "structuring" | "review";

export default function NewIdeaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-navy/60">Loading…</div>}>
      <NewIdeaInner />
    </Suspense>
  );
}

function NewIdeaInner() {
  const router = useRouter();
  const params = useSearchParams();
  const via = params.get("via");
  const createIdea = useIdeaStore((s) => s.createIdea);

  const [mode, setMode] = useState<Mode | null>(null);
  const [phase, setPhase] = useState<Phase>("write");
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
  const [result, setResult] = useState<StructureResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  const speech = useSpeech((t, isFinal) => {
    if (isFinal) {
      setText((prev) => (prev ? `${prev} ${t}`.replace(/\s+/g, " ") : t));
      setInterim("");
    } else {
      setInterim(t);
    }
  });

  // If arriving via "speak", auto-start the mic once a mode is chosen.
  useEffect(() => {
    if (mode && via === "speak" && speech.supported && !speech.listening && phase === "write") {
      speech.start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const composed = (text + (interim ? ` ${interim}` : "")).trim();
  const pii = useMemo(() => summarizePii(detectPii(composed)), [composed]);
  const ready = composed.length >= 20;

  async function start() {
    if (!mode || !ready) return;
    speech.stop();
    setError(null);
    setPhase("structuring");
    try {
      const res = await structureIdeaRemote(composed, mode);
      setResult(res);
      setPhase("review");
    } catch {
      setError("I couldn't structure that just now. Try again in a moment.");
      setPhase("write");
    }
  }

  function enterObservatory() {
    if (!mode || !result) return;
    const id = createIdea(mode, composed, {
      structure: result.structure,
      assumptions: result.assumptions,
      unknowns: result.unknowns,
    });
    router.push(`/idea/${id}`);
  }

  function backToWrite() {
    setPhase("write");
    setResult(null);
  }

  return (
    <main className="paper-grain min-h-dvh">
      <div className="mx-auto max-w-6xl px-5 pb-24 pt-8 sm:px-8">
        <BackLink href="/">Home</BackLink>

        {!mode ? (
          <ModePicker onPick={(m) => setMode(m)} />
        ) : (
          <section className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]">
            {/* Capture */}
            <div>
              <div className="mb-5 flex items-start gap-4">
                <Companion
                  size={60}
                  state={
                    phase === "structuring"
                      ? "thinking"
                      : speech.listening
                        ? "listening"
                        : "idle"
                  }
                />
                <div className="pt-1">
                  <Eyebrow>{mode} idea</Eyebrow>
                  <h1 className="font-display text-2xl font-semibold text-ink">
                    {phase === "review" ? "Here's what I'm hearing." : "Tell me about your idea."}
                  </h1>
                  <p className="text-sm text-navy/70">
                    {phase === "review"
                      ? "Have a look on the right. Edit anything, or head into the Observatory."
                      : "Speak or type, naturally. Don't organise it — when you're ready, hit Start and I'll make sense of it."}
                  </p>
                </div>
              </div>

              <div className="card p-4">
                <textarea
                  ref={taRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  readOnly={phase !== "write"}
                  placeholder="e.g. I keep noticing that small manufacturers spend days chasing suppliers by email. What if an assistant handled the back-and-forth and flagged the best quotes…"
                  className="min-h-[220px] w-full resize-y bg-transparent p-2 text-ink outline-none placeholder:text-navy/35 read-only:opacity-70"
                  aria-label="Describe your idea"
                />
                {interim && (
                  <p className="px-2 pb-2 text-sm italic text-indigo">{interim}…</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone/70 px-2 pt-3">
                  <div className="flex items-center gap-2">
                    {phase === "write" && speech.supported ? (
                      <button
                        onClick={() => (speech.listening ? speech.stop() : speech.start())}
                        className={speech.listening ? "btn-primary" : "btn-ghost"}
                        aria-pressed={speech.listening}
                      >
                        <span aria-hidden>🎙️</span>
                        {speech.listening ? "Listening… tap to stop" : "Speak"}
                      </button>
                    ) : phase === "write" ? (
                      <span className="text-xs text-navy/50">
                        Voice input isn&apos;t supported in this browser — typing works
                        perfectly.
                      </span>
                    ) : null}
                    {phase === "write" && text && (
                      <button onClick={() => setText("")} className="btn-quiet">
                        Clear
                      </button>
                    )}
                  </div>
                  <span className="text-xs text-navy/45">{composed.length} chars</span>
                </div>
              </div>

              {pii.length > 0 && phase === "write" && (
                <div className="mt-3 rounded-xl border border-amber/40 bg-amber-soft/60 p-3 text-sm text-ink/80">
                  <span className="font-medium">Heads up:</span> I noticed what looks
                  like a {pii.join(", ")}. It stays on your device, and I strip it
                  before anything is ever sent for research.
                </div>
              )}

              {error && (
                <div className="mt-3 rounded-xl border border-coral/40 bg-coral-soft/60 p-3 text-sm text-ink/80">
                  {error}
                </div>
              )}

              {/* Actions */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                {phase === "write" && (
                  <>
                    <button onClick={start} disabled={!ready} className="btn-primary">
                      Start →
                    </button>
                    <button onClick={() => setMode(null)} className="btn-quiet">
                      Change idea type
                    </button>
                  </>
                )}
                {phase === "structuring" && (
                  <span className="inline-flex items-center gap-2 text-sm text-navy/70">
                    <span className="h-2 w-2 animate-breathe rounded-full bg-indigo" />
                    Making sense of your idea…
                  </span>
                )}
                {phase === "review" && (
                  <>
                    <button onClick={enterObservatory} className="btn-primary">
                      Enter the Observatory →
                    </button>
                    <button onClick={backToWrite} className="btn-ghost">
                      Edit idea
                    </button>
                  </>
                )}
              </div>
              {phase === "write" && !ready && composed.length > 0 && (
                <p className="mt-2 text-xs text-navy/50">
                  A couple more sentences and you can hit Start.
                </p>
              )}
            </div>

            {/* Right column: placeholder until Start, then the structured reading */}
            <div className="lg:sticky lg:top-8 lg:self-start">
              {phase === "write" ? (
                <AwaitingPanel />
              ) : phase === "structuring" ? (
                <StructuringPanel />
              ) : result ? (
                <div>
                  <div className="mb-3 flex items-center gap-2 text-xs text-navy/60">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${result.live ? "bg-moss" : "bg-amber"}`}
                    />
                    {result.live
                      ? "Structured by Claude from what you wrote."
                      : "Structured locally (no AI key configured — the honest fallback)."}
                  </div>
                  <StructuredIdeaPanel
                    structure={result.structure}
                    assumptions={result.assumptions}
                    unknowns={result.unknowns}
                  />
                </div>
              ) : null}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function ModePicker({ onPick }: { onPick: (m: Mode) => void }) {
  return (
    <section className="mx-auto mt-8 max-w-3xl">
      <div className="mb-8 flex items-start gap-4">
        <Companion size={64} />
        <div className="pt-2">
          <h1 className="font-display text-3xl font-semibold text-ink">
            What kind of idea is this?
          </h1>
          <p className="mt-1 text-navy/70">
            This just tunes how deep we go — the way we investigate is the same.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {MODES.map((m) => (
          <button
            key={m.mode}
            onClick={() => onPick(m.mode)}
            className="card group flex flex-col gap-3 p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-lift"
            style={{ borderTopWidth: 3, borderTopColor: m.token }}
          >
            <div className="flex items-center justify-between">
              <span className="text-3xl" aria-hidden>
                {m.emoji}
              </span>
              {m.early && <span className="chip bg-amber-soft text-amber">early</span>}
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-ink">{m.title}</h2>
              <p className="mt-1 text-sm text-navy/70">{m.blurb}</p>
            </div>
            <p className="mt-auto text-sm italic text-ink/60">&ldquo;{m.feel}&rdquo;</p>
          </button>
        ))}
      </div>
    </section>
  );
}

function AwaitingPanel() {
  return (
    <div className="card flex min-h-[320px] flex-col items-center justify-center gap-4 p-8 text-center">
      <Companion size={56} state="idle" />
      <div>
        <p className="font-display text-lg font-semibold text-ink">
          I&apos;ll structure this once you hit Start.
        </p>
        <p className="mx-auto mt-1 max-w-xs text-sm text-navy/60">
          Then I&apos;ll lay out what I understand, the problem, the assumptions
          you&apos;re making, and the unknowns worth investigating — each honestly
          labelled.
        </p>
      </div>
    </div>
  );
}

function StructuringPanel() {
  return (
    <div className="card flex min-h-[320px] flex-col items-center justify-center gap-4 p-8 text-center">
      <Nex size={72} emotion="search" />
      <div>
        <RotatingLine
          className="font-display text-lg font-semibold text-ink"
          lines={[
            "Nex is reading your idea…",
            "Untangling the problem…",
            "Spotting the assumptions you're making…",
            "Lining up the good questions…",
          ]}
        />
        <div className="mx-auto mt-4 w-full max-w-xs space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-3 animate-pulse rounded-full bg-stone/60"
              style={{ width: `${90 - i * 12}%` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function RotatingLine({ lines, className }: { lines: string[]; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % lines.length), 1500);
    return () => clearInterval(t);
  }, [lines.length]);
  return (
    <p key={i} className={`animate-risein ${className ?? ""}`}>
      {lines[i]}
    </p>
  );
}
