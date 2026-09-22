"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Companion } from "@/components/Companion";
import { BackLink, Eyebrow } from "@/components/atoms";
import { StructuredIdeaPanel } from "@/components/StructuredIdeaPanel";
import { useSpeech } from "@/lib/useSpeech";
import { useIdeaStore } from "@/lib/store";
import {
  structureIdea,
  detectInitialAssumptions,
  detectInitialUnknowns,
} from "@/lib/ideaCapture";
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
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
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
    if (mode && via === "speak" && speech.supported && !speech.listening) {
      speech.start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const composed = (text + (interim ? ` ${interim}` : "")).trim();
  const structure = useMemo(() => structureIdea(composed), [composed]);
  const assumptions = useMemo(
    () => (composed.length > 12 ? detectInitialAssumptions(structure) : []),
    [structure, composed.length],
  );
  const unknowns = useMemo(
    () => (composed.length > 12 ? detectInitialUnknowns(structure) : []),
    [structure, composed.length],
  );
  const pii = useMemo(() => summarizePii(detectPii(composed)), [composed]);

  const ready = composed.length >= 20;

  function submit() {
    if (!mode || !ready) return;
    speech.stop();
    const id = createIdea(mode, composed, structureIdea(composed));
    router.push(`/idea/${id}`);
  }

  return (
    <main className="paper-grain min-h-dvh">
      <div className="mx-auto max-w-6xl px-5 pb-24 pt-8 sm:px-8">
        <BackLink href="/">Home</BackLink>

        {!mode ? (
          <section className="mx-auto mt-8 max-w-3xl">
            <div className="mb-8 flex items-start gap-4">
              <Companion size={64} />
              <div className="pt-2">
                <h1 className="font-display text-3xl font-semibold text-ink">
                  What kind of idea is this?
                </h1>
                <p className="mt-1 text-navy/70">
                  This just tunes how deep we go — the way we investigate is the
                  same. You can change nothing else about your idea by choosing.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {MODES.map((m) => (
                <button
                  key={m.mode}
                  onClick={() => setMode(m.mode)}
                  className="card group flex flex-col gap-3 p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-lift"
                  style={{ borderTopWidth: 3, borderTopColor: m.token }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-3xl" aria-hidden>
                      {m.emoji}
                    </span>
                    {m.early && (
                      <span className="chip bg-amber-soft text-amber">early</span>
                    )}
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-semibold text-ink">
                      {m.title}
                    </h2>
                    <p className="mt-1 text-sm text-navy/70">{m.blurb}</p>
                  </div>
                  <p className="mt-auto text-sm italic text-ink/60">
                    &ldquo;{m.feel}&rdquo;
                  </p>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]">
            {/* Capture */}
            <div>
              <div className="mb-5 flex items-start gap-4">
                <Companion
                  size={60}
                  state={speech.listening ? "listening" : composed ? "thinking" : "idle"}
                />
                <div className="pt-1">
                  <Eyebrow>{mode} idea</Eyebrow>
                  <h1 className="font-display text-2xl font-semibold text-ink">
                    Tell me about your idea.
                  </h1>
                  <p className="text-sm text-navy/70">
                    Speak or type, naturally. Don&apos;t organise it — I&apos;ll do that
                    on the right as you go.
                  </p>
                </div>
              </div>

              <div className="card p-4">
                <textarea
                  ref={taRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="e.g. I keep noticing that small manufacturers spend days chasing suppliers by email. What if an assistant handled the back-and-forth and flagged the best quotes…"
                  className="min-h-[220px] w-full resize-y bg-transparent p-2 text-ink outline-none placeholder:text-navy/35"
                  aria-label="Describe your idea"
                />
                {interim && (
                  <p className="px-2 pb-2 text-sm italic text-indigo">{interim}…</p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone/70 px-2 pt-3">
                  <div className="flex items-center gap-2">
                    {speech.supported ? (
                      <button
                        onClick={() => (speech.listening ? speech.stop() : speech.start())}
                        className={speech.listening ? "btn-primary" : "btn-ghost"}
                        aria-pressed={speech.listening}
                      >
                        <span aria-hidden>🎙️</span>
                        {speech.listening ? "Listening… tap to stop" : "Speak"}
                      </button>
                    ) : (
                      <span className="text-xs text-navy/50">
                        Voice input isn&apos;t supported in this browser — typing works
                        perfectly.
                      </span>
                    )}
                    {text && (
                      <button onClick={() => setText("")} className="btn-quiet">
                        Clear
                      </button>
                    )}
                  </div>
                  <span className="text-xs text-navy/45">{composed.length} chars</span>
                </div>
              </div>

              {pii.length > 0 && (
                <div className="mt-3 rounded-xl border border-amber/40 bg-amber-soft/60 p-3 text-sm text-ink/80">
                  <span className="font-medium">Heads up:</span> I noticed what looks
                  like a {pii.join(", ")}. It stays on your device, and I strip it
                  before anything is ever sent for research.
                </div>
              )}

              <div className="mt-6 flex items-center gap-3">
                <button onClick={submit} disabled={!ready} className="btn-primary">
                  Enter the Observatory →
                </button>
                <button onClick={() => setMode(null)} className="btn-quiet">
                  Change idea type
                </button>
              </div>
              {!ready && composed.length > 0 && (
                <p className="mt-2 text-xs text-navy/50">
                  A couple more sentences and I&apos;ll have enough to start.
                </p>
              )}
            </div>

            {/* Live structure */}
            <div className="lg:sticky lg:top-8 lg:self-start">
              <StructuredIdeaPanel
                structure={structure}
                assumptions={assumptions}
                unknowns={unknowns}
                live={composed.length > 0}
              />
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
