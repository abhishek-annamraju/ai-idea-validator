"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Companion, Nex } from "@/components/Companion";
import { BackLink, Eyebrow } from "@/components/atoms";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { buddySprite } from "@/lib/buddies";
import type { NexEmotion } from "@/lib/nex";
import { StructuredIdeaPanel } from "@/components/StructuredIdeaPanel";
import { useVoiceInput } from "@/lib/useVoiceInput";
import { VoiceButton, VoiceNote } from "@/components/VoiceButton";
import { useIdeaStore } from "@/lib/store";
import { structureIdeaRemote, type StructureResponse } from "@/lib/client";
import { detectPii, summarizePii } from "@/lib/pii";
import type { Mode } from "@/lib/types";
import { AttachButton, DocChips, readingNote } from "@/components/Attach";
import { useDocAttach } from "@/lib/useDocAttach";
import { docsContext } from "@/lib/docs";
import { composeGrowth } from "@/lib/growth";

const MODES: {
  mode: Mode;
  emoji: string;
  title: string;
  blurb: string;
  feel: string;
  token: string;
  /** What this mode actually changes about the investigation. */
  changes: string[];
  /** Nex's mood on the card. */
  nex: NexEmotion;
  early?: boolean;
}[] = [
  {
    mode: "hobby",
    emoji: "🌱",
    title: "Hobby idea",
    blurb: "Something you're curious about.",
    feel: "Let's explore this idea together.",
    token: "#648C72",
    nex: "happy",
    changes: ["Lighter, quicker research", "Encouraging, curious tone", "Fun and doability over business models"],
  },
  {
    mode: "venture",
    emoji: "🚀",
    title: "Venture idea",
    blurb: "Something you might build into a business.",
    feel: "Let's investigate this properly before I commit.",
    token: "#6257D9",
    nex: "confident",
    changes: ["Deep research with sources", "Buyers, pricing and competition", "Your assumptions get tested hard"],
  },
  {
    mode: "growth",
    emoji: "📈",
    title: "Growth idea",
    blurb: "Something you want to improve, expand, or transform.",
    feel: "Let's find the leverage worth pursuing.",
    token: "#E5A84B",
    nex: "star",
    changes: ["For something that already exists", "Finds the leverage and constraints", "Rigorous, evidence-first questions"],
    early: true,
  },
];

type Phase = "write" | "structuring" | "review";

interface Draft {
  mode: Mode | null;
  text: string;
  /** Growth ideas: what exists today (the text is then what's new). */
  base?: string;
  result: StructureResponse | null;
  savedAt: number;
}
const DRAFT_KEY = "ei-new-idea-draft-v1";
const DRAFT_TTL = 7 * 24 * 60 * 60 * 1000;

function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Draft;
    return Date.now() - (d.savedAt || 0) < DRAFT_TTL ? d : null;
  } catch {
    return null;
  }
}

function saveDraft(d: Draft | null) {
  try {
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* private mode etc.: the draft just won't survive a refresh */
  }
}

const GROWTH_SPARKS = [
  { label: "✨ A new feature or offering…", text: "I want to add " },
  { label: "🌍 A new market or customer…", text: "I want to take it to " },
  { label: "⚙️ A better way to run it…", text: "I want to change how we " },
];

/** Half-formed starters you can edit into your own idea. */
const SPARKS = [
  { label: "😤 Something that annoys me…", text: "Something that keeps annoying me is " },
  { label: "🔁 A thing I do by hand every week…", text: "Every week I end up doing this by hand: " },
  { label: "🤔 What if there was a way to…", text: "What if there was a way to " },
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
  const [phase, setPhase] = useState<Phase>("write");
  const [text, setText] = useState("");
  const [base, setBase] = useState("");
  const [interim, setInterim] = useState("");
  const growth = mode === "growth";
  // Growth ideas have two boxes: your voice goes into the one you were last in (what exists, to begin with).
  const [aim, setAim] = useState<"base" | "text">("base");
  const aimRef = useRef<"base" | "text">("base");
  aimRef.current = growth ? aim : "text";
  const [result, setResult] = useState<StructureResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement | null>(null);

  // Your draft survives a refresh: the idea type, what you wrote and the reading so far.
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const d = loadDraft();
    if (d && (d.text || d.mode)) {
      setMode(d.mode);
      setText(d.text);
      setBase(d.base ?? "");
      if (d.result) {
        setResult(d.result);
        setPhase("review");
      }
      setRestored(true);
    }
    setDraftLoaded(true);
  }, []);
  useEffect(() => {
    if (!draftLoaded) return;
    saveDraft(mode || text || base ? { mode, text, base, result: phase === "review" ? result : null, savedAt: Date.now() } : null);
  }, [draftLoaded, mode, text, base, result, phase]);

  function startFresh() {
    saveDraft(null);
    setRestored(false);
    setMode(null);
    setText("");
    setBase("");
    setResult(null);
    setPhase("write");
  }

  // Speech → text first (gpt-transcribe when configured); the words land in your
  // draft, and only "Start" sends them on to Claude.
  const speech = useVoiceInput((t, isFinal) => {
    if (isFinal) {
      (aimRef.current === "base" ? setBase : setText)((prev) => (prev ? `${prev} ${t}`.replace(/\s+/g, " ") : t));
      setInterim("");
    } else {
      setInterim(t);
    }
  });

  // If arriving via "speak", start the mic once a mode is chosen (and we know how we'll listen).
  const autoMic = useRef(false);
  useEffect(() => {
    if (autoMic.current || !mode || via !== "speak" || !speech.checked || phase !== "write") return;
    autoMic.current = true;
    if (speech.supported && !speech.busy) speech.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, speech.checked]);

  const baseNow = growth ? (base + (interim && aimRef.current === "base" ? ` ${interim}` : "")).trim() : "";
  const newNow = (text + (interim && aimRef.current === "text" ? ` ${interim}` : "")).trim();
  const composed = growth ? composeGrowth(baseNow, newNow) : newNow;
  const pii = useMemo(() => summarizePii(detectPii(composed)), [composed]);
  // Documents: read in full as soon as they're picked; Start waits until every one has been.
  const docs = useDocAttach({ via: "idea", ideaText: composed });
  const readDocs = docs.all.filter((d) => d.status === "ready");
  const enough = growth
    ? (baseNow.length >= 10 || readDocs.length > 0) && newNow.length >= 10
    : composed.length >= 20 || (readDocs.length > 0 && composed.length >= 3);
  const ready = enough && !speech.busy && !docs.reading;

  async function start() {
    if (!mode || !ready) return;
    speech.stop();
    setError(null);
    setPhase("structuring");
    try {
      const res = await structureIdeaRemote(composed, mode, docsContext(readDocs));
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
      documents: readDocs,
    });
    saveDraft(null); // it's a real idea now
    router.push(`/idea/${id}`);
  }

  function backToWrite() {
    setPhase("write");
    setResult(null);
  }

  return (
    <main className="relative min-h-dvh">
      <SceneBackdrop
        src="/scenes/living-room-blur.webp"
        overlay="bg-gradient-to-b from-warmbg/70 via-warmbg/85 to-warmbg"
      />
      <div className={`relative z-10 mx-auto max-w-7xl px-5 pt-6 sm:px-8 lg:px-12 ${phase === "review" ? "pb-28 lg:pb-12" : "pb-12"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BackLink href="/">Home</BackLink>
          {restored && (
            <p className="flex items-center gap-2 rounded-full bg-paper/85 px-3 py-1 text-xs text-navy/70 shadow-card backdrop-blur">
              <span aria-hidden>📝</span> Picked up where you left off
              <button onClick={startFresh} className="font-medium text-indigo hover:underline">
                Start fresh
              </button>
            </p>
          )}
        </div>

        {!mode ? (
          <ModePicker onPick={(m) => setMode(m)} />
        ) : (
          <section
            className={`mt-6 grid gap-8 ${
              phase === "review"
                ? "lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]"
                : "lg:min-h-[calc(100dvh-8rem)] lg:grid-cols-[1fr_1fr] lg:items-center"
            }`}
          >
            {/* Capture (pinned beside the long reading once it's ready) */}
            <div
              className={
                phase === "review" ? "scroll-slim lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:pr-1" : ""
              }
            >
              <div className="mb-5 flex items-start gap-4">
                <Companion
                  size={60}
                  state={
                    phase === "structuring" || speech.transcribing
                      ? "thinking"
                      : speech.listening
                        ? "listening"
                        : "idle"
                  }
                />
                <div className="pt-1">
                  <Eyebrow>{mode} idea</Eyebrow>
                  <h1 className="font-display text-2xl font-semibold text-ink">
                    {phase === "review" ? "Here's what I'm hearing." : growth ? "What exists, and what's new?" : "Tell me about your idea."}
                  </h1>
                  <p className="text-sm text-navy/70">
                    {phase === "review"
                      ? "Have a look at how I've read it. If it feels right, step into your Observatory."
                      : growth
                        ? "First, what you already have. Then, what you want to bring in. Speak or type, naturally; I'll make sense of it."
                        : "Speak or type, naturally. Don't organise it — when you're ready, hit Start and I'll make sense of it."}
                  </p>
                </div>
              </div>

              {phase === "review" ? (
                <figure className="relative rounded-2xl border border-stone/70 bg-paper/80 p-4 pl-5 shadow-card backdrop-blur">
                  <span aria-hidden className="absolute left-2 top-1 font-display text-4xl leading-none text-indigo/30">
                    &ldquo;
                  </span>
                  <blockquote className="scroll-slim max-h-32 overflow-y-auto whitespace-pre-line pl-3 text-[15px] italic leading-relaxed text-ink/75">
                    {composed}
                  </blockquote>
                  <figcaption className="mt-2 flex items-center justify-between pl-3 text-xs text-navy/50">
                    <span>What you told me</span>
                    <button onClick={backToWrite} className="font-medium text-indigo hover:underline">
                      ✏️ Edit
                    </button>
                  </figcaption>
                </figure>
              ) : (
              <div className="card p-4">
                {growth && (
                  <>
                    <GrowthStep n={1} htmlFor="growth-base" title="What exists today?" hint="The product, service, business or system you already have." />
                    <textarea
                      id="growth-base"
                      value={base}
                      onChange={(e) => setBase(e.target.value)}
                      onFocus={() => setAim("base")}
                      readOnly={phase !== "write"}
                      placeholder="e.g. We run a meal-kit subscription for busy families in two cities, about 3,000 active customers, mostly weekly boxes…"
                      className="min-h-[110px] w-full resize-y bg-transparent p-2 text-ink outline-none placeholder:text-navy/35 read-only:opacity-70"
                    />
                    {interim && aim === "base" && <p className="px-2 pb-2 text-sm italic text-indigo">{interim}…</p>}
                    <PartDocs docs={docs} part="existing" label="Attach docs about it" live={phase === "write"} />
                    <div aria-hidden className="mx-2 my-2 border-t border-dashed border-stone" />
                    <GrowthStep n={2} htmlFor="growth-new" title="What are you trying to bring in new?" hint="The change: a feature, a new market, a new model, a transformation." />
                  </>
                )}
                <textarea
                  id={growth ? "growth-new" : undefined}
                  ref={taRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onFocus={() => setAim("text")}
                  readOnly={phase !== "write"}
                  placeholder={
                    growth
                      ? "e.g. Add a kids' nutrition plan for families with allergies, planned with a dietitian and delivered in the same box…"
                      : "e.g. I keep noticing that small manufacturers spend days chasing suppliers by email. What if an assistant handled the back-and-forth and flagged the best quotes…"
                  }
                  className={`${growth ? "min-h-[130px]" : "min-h-[240px]"} w-full resize-y bg-transparent p-2 text-ink outline-none placeholder:text-navy/35 read-only:opacity-70`}
                  aria-label={growth ? undefined : "Describe your idea"}
                />
                {interim && aimRef.current === "text" && (
                  <p className="px-2 pb-2 text-sm italic text-indigo">{interim}…</p>
                )}
                {growth && <PartDocs docs={docs} part="idea" label="Attach docs about the new part" live={phase === "write"} />}
                {!growth && docs.all.length > 0 && (
                  <div className="px-2 pb-2">
                    <DocChips docs={docs.all} onRemove={phase === "write" ? docs.remove : undefined} />
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone/70 px-2 pt-3">
                  <div className="flex items-center gap-2">
                    {phase === "write" && !growth && <AttachButton onPick={docs.pick} disabled={docs.full} />}
                    {phase === "write" && speech.supported ? (
                      <VoiceButton voice={speech} />
                    ) : phase === "write" && speech.checked ? (
                      <span className="text-xs text-navy/50">
                        Voice input isn&apos;t supported in this browser — typing works
                        perfectly.
                      </span>
                    ) : null}
                    {phase === "write" && (text || base) && (
                      <button
                        onClick={() => {
                          setText("");
                          setBase("");
                        }}
                        className="btn-quiet"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <span className="text-xs text-navy/45">
                    {composed.length} chars{docs.all.length ? ` · ${docs.all.length}/10 docs` : ""}
                  </span>
                </div>
                {phase === "write" && <VoiceNote voice={speech} />}
              </div>
              )}

              {phase === "write" && !newNow && (!growth || baseNow) && (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-navy/50">Stuck? Start from a spark</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(growth ? GROWTH_SPARKS : SPARKS).map((sp) => (
                      <button
                        key={sp.label}
                        onClick={() => {
                          setText(sp.text);
                          taRef.current?.focus();
                        }}
                        className="chip border border-stone bg-paper !py-1.5 text-sm text-ink/80 transition-colors hover:border-indigo/40 hover:bg-indigo-soft/50"
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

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
                      {docs.reading ? "Reading your documents…" : "Start →"}
                    </button>
                    <button onClick={() => setMode(null)} className="btn-quiet">
                      Change idea type
                    </button>
                    <Link href="/why2" className="ml-auto text-sm text-navy/60 hover:text-indigo hover:underline">
                      Not sure where to start? Why do you need this? →
                    </Link>
                  </>
                )}
                {phase === "structuring" && (
                  <span className="inline-flex items-center gap-2 text-sm text-navy/70">
                    <span className="h-2 w-2 animate-breathe rounded-full bg-indigo" />
                    Making sense of your idea…
                  </span>
                )}
                {phase === "review" && (
                  <div className="relative w-full overflow-hidden rounded-3xl bg-gradient-to-br from-indigo via-indigo-deep to-[#2E2785] p-6 text-paper shadow-lift">
                    <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                    <span aria-hidden className="pointer-events-none absolute -bottom-12 left-10 h-32 w-32 rounded-full bg-teal/30 blur-2xl" />
                    <div className="relative flex items-start gap-3">
                      <Nex size={56} emotion="star" float={false} />
                      <div>
                        <p className="font-display text-2xl font-semibold leading-tight">Feels like your idea? 🔭</p>
                        <p className="mt-1 text-sm text-paper/80">
                          Step into your Observatory. Your buddies have already read it, so check your phone 👀
                        </p>
                      </div>
                    </div>
                    <div className="relative mt-5 flex flex-wrap items-center gap-3">
                      <span className="relative inline-flex">
                        <span aria-hidden className="absolute inset-0 animate-pulsering rounded-full bg-white/40" />
                        <button
                          onClick={enterObservatory}
                          className="relative inline-flex items-center gap-2 rounded-full bg-paper px-6 py-3 text-base font-semibold text-indigo-deep shadow-[0_10px_30px_-8px_rgba(255,255,255,0.6)] transition-transform hover:-translate-y-0.5 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                        >
                          Enter the Observatory <span aria-hidden>→</span>
                        </button>
                      </span>
                      <button onClick={backToWrite} className="rounded-full px-4 py-2 text-sm font-medium text-paper/85 hover:bg-white/10">
                        ✏️ Edit idea
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {phase === "review" && result && <ReviewSidekick />}

              {phase === "write" && docs.error ? (
                <p role="alert" className="mt-2 text-xs text-coral">
                  {docs.error}
                </p>
              ) : phase === "write" && docs.reading ? (
                <p className="mt-2 text-xs text-navy/50">{readingNote(docs.all)} I&apos;ll start once I&apos;ve read every one.</p>
              ) : phase === "write" && speech.busy ? (
                <p className="mt-2 text-xs text-navy/50">
                  {speech.transcribing ? "Writing down what you said…" : "Tap the mic when you're done, then hit Start."}
                </p>
              ) : phase === "write" && growth && !ready && composed.length > 0 ? (
                <p className="mt-2 text-xs text-navy/50">
                  {baseNow.length < 10 && !readDocs.length ? "First, a line or two on what exists today." : "Now, what are you bringing in new? A sentence or two and you can hit Start."}
                </p>
              ) : phase === "write" && !ready && composed.length > 0 ? (
                <p className="mt-2 text-xs text-navy/50">
                  A couple more sentences and you can hit Start.
                </p>
              ) : null}
            </div>

            {/* Right column: placeholder until Start, then the structured reading */}
            <div>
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
                    essentials
                    footer={<SavedForLater result={result} />}
                  />
                </div>
              ) : null}
            </div>
          </section>
        )}
        {mode && phase === "review" && (
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone/70 bg-paper/90 p-3 backdrop-blur lg:hidden">
            <button onClick={enterObservatory} className="btn-primary w-full !py-3 text-base shadow-lift">
              🔭 Enter the Observatory →
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

/** A growth idea's box keeps its own documents: about what exists, or about the new part. */
function PartDocs({ docs, part, label, live }: { docs: ReturnType<typeof useDocAttach>; part: "existing" | "idea"; label: string; live: boolean }) {
  const mine = docs.all.filter((d) => (part === "existing" ? d.via === "existing" : d.via !== "existing"));
  if (!live && !mine.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
      {live && <AttachButton onPick={(f) => docs.pick(f, part)} disabled={docs.full} label={label} />}
      <DocChips docs={mine} onRemove={live ? docs.remove : undefined} />
    </div>
  );
}

function GrowthStep({ n, htmlFor, title, hint }: { n: number; htmlFor: string; title: string; hint: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-2 flex items-start gap-2.5 px-2 pt-1">
      <span aria-hidden className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-soft text-xs font-bold text-amber">
        {n}
      </span>
      <span>
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-xs text-navy/55">{hint}</span>
      </span>
    </label>
  );
}

function ModePicker({ onPick }: { onPick: (m: Mode) => void }) {
  return (
    <section className="flex min-h-[calc(100dvh-7rem)] flex-col justify-center py-6">
      <div className="mb-8 flex items-center gap-4">
        <Companion size={72} />
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink sm:text-5xl">What kind of idea is this?</h1>
          <p className="mt-1 text-lg text-navy/70">
            This just tunes how deep I go. The way I investigate is the same.
          </p>
        </div>
      </div>

      {/* The venture idea is the main road: its card is a little bigger. */}
      <div className="grid gap-5 sm:grid-cols-[1fr_1.15fr_1fr] lg:grid-cols-[1fr_1.25fr_1fr] lg:items-center">
        {MODES.map((m, i) => {
          const big = m.mode === "venture";
          return (
          <button
            key={m.mode}
            onClick={() => onPick(m.mode)}
            className={`card group flex h-full animate-risein flex-col overflow-hidden text-left transition-all duration-200 hover:-translate-y-1.5 hover:shadow-lift focus-visible:-translate-y-1.5 ${
              big ? "shadow-lift ring-2 ring-indigo/25 lg:h-[calc(100%+2rem)]" : ""
            }`}
            style={{ animationDelay: `${i * 0.08}s` }}
          >
            {/* A little scene for each mode: Nex in the matching mood */}
            <div
              className={`relative flex items-end justify-between px-6 pb-3 ${big ? "h-44" : "h-36"}`}
              style={{ background: `linear-gradient(160deg, ${m.token}33 0%, ${m.token}14 55%, transparent 100%)` }}
            >
              <span className={`mb-2 drop-shadow-sm ${big ? "text-6xl" : "text-5xl"} transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110`} aria-hidden>
                {m.emoji}
              </span>
              <div className="transition-transform duration-300 group-hover:-translate-y-1">
                <Nex size={big ? 128 : 104} emotion={m.nex} float={false} />
              </div>
              {m.early && <span className="chip absolute right-4 top-4 bg-amber-soft text-amber">early</span>}
              <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: m.token }} />
            </div>
            <div className={`flex flex-1 flex-col gap-3 p-6 ${big ? "pt-5" : "pt-4"}`}>
              <div>
                <h2 className={`font-display font-semibold text-ink ${big ? "text-3xl" : "text-2xl"}`}>{m.title}</h2>
                <p className={`mt-1 text-navy/70 ${big ? "text-[17px]" : ""}`}>{m.blurb}</p>
              </div>
              <ul className={`space-y-1.5 border-t border-stone/70 pt-3 text-ink/75 ${big ? "text-[15px]" : "text-sm"}`}>
                {m.changes.map((c) => (
                  <li key={c} className="flex gap-2">
                    <span aria-hidden style={{ color: m.token }}>
                      ✓
                    </span>
                    {c}
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex items-end justify-between gap-3 pt-2">
                <p className="text-sm italic text-ink/60">&ldquo;{m.feel}&rdquo;</p>
                <span
                  className="shrink-0 rounded-full px-3 py-1 text-sm font-medium text-paper opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  style={{ backgroundColor: m.token }}
                  aria-hidden
                >
                  Pick →
                </span>
              </div>
            </div>
          </button>
          );
        })}
      </div>
    </section>
  );
}

/** Beside the reading: the idea at a glance, and what's about to happen. */
function ReviewSidekick() {
  const next = [
    { emoji: "📱", title: "Kai & Maya text you", sub: "They've read it. Expect opinions." },
    { emoji: "🛋️", title: "They come over this evening", sub: "Kai pokes holes, Maya asks why." },
    { emoji: "☕", title: "Then, Remy, your mentor", sub: "Coffee, and the questions underneath the questions." },
  ];
  return (
    <div className="mt-5 space-y-4">
      <div className="rounded-2xl border border-stone/70 bg-paper/85 p-4 shadow-card backdrop-blur">
        <p className="label-eyebrow">What happens next</p>
        <ol className="relative mt-3 space-y-3">
          <span aria-hidden className="absolute bottom-3 left-[17px] top-3 w-px bg-stone" />
          {next.map((st) => (
            <li key={st.title} className="relative flex items-start gap-3">
              <span className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warmbg text-lg ring-4 ring-paper" aria-hidden>
                {st.emoji}
              </span>
              <span>
                <span className="block font-medium leading-snug text-ink">{st.title}</span>
                <span className="block text-sm text-navy/60">{st.sub}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

const PREVIEW_SECTIONS: [string, string][] = [
  ["💡 What I understand", "#6257D9"],
  ["🎯 Problem I think you're solving", "#D96C5F"],
  ["🛠️ Potential solution I think you have in mind", "#3FA7A3"],
];

/** The rest of the reading is done quietly and waits in the Observatory. */
function SavedForLater({ result }: { result: StructureResponse }) {
  const bits = [
    result.structure.users && "who it might help",
    result.assumptions.length && `${result.assumptions.length} things you might be assuming`,
    result.unknowns.length && `${result.unknowns.length} open questions`,
  ].filter(Boolean) as string[];
  if (!bits.length) return null;
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0];
  return (
    <p className="mx-4 mb-4 flex items-start gap-2 rounded-2xl bg-warmbg/70 px-4 py-3 text-sm text-navy/70">
      <span aria-hidden>🗂️</span>
      <span>
        I&apos;ve also jotted down {list}. No need to look now: they&apos;ll be waiting in your Observatory.
      </span>
    </p>
  );
}

function AwaitingPanel() {
  return (
    <div className="card flex flex-col p-6">
      <div className="flex items-center gap-3">
        <Companion size={48} state="idle" />
        <div>
          <p className="font-display text-lg font-semibold leading-tight text-ink">
            I&apos;ll structure this once you hit Start.
          </p>
          <p className="text-sm text-navy/60">Each part honestly labelled: what you said vs. what I inferred.</p>
        </div>
      </div>
      <ul className="mt-5 flex flex-col gap-3" aria-label="What you'll get">
        {PREVIEW_SECTIONS.map(([label, color], i) => (
          <li
            key={label}
            className="rounded-xl border border-dashed border-stone border-l-4 bg-paper/60 p-3"
            style={{ borderLeftColor: color, borderLeftStyle: "solid" }}
          >
            <p className="text-sm font-medium text-navy/70">{label}</p>
            <div aria-hidden className="mt-2 space-y-1.5">
              <div className="h-2 rounded-full bg-stone/60" style={{ width: `${82 - i * 7}%` }} />
              <div className="h-2 rounded-full bg-stone/40" style={{ width: `${56 - i * 4}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-indigo-soft/60 p-3">
        <div className="flex shrink-0 -space-x-3" aria-hidden>
          {["kai", "maya"].map((id, i) => (
            <div key={id} className="h-11 w-11 overflow-hidden rounded-full bg-paper ring-2 ring-paper" style={{ zIndex: 2 - i }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={buddySprite(id, "wave")} alt="" className="h-full w-full object-cover object-top" />
            </div>
          ))}
        </div>
        <p className="text-sm text-ink/80">
          <span className="font-medium text-ink">Then:</span> Kai and Maya come over to talk it through. 🍕
        </p>
      </div>
    </div>
  );
}

function StructuringPanel() {
  return (
    <div className="card flex h-full min-h-[320px] flex-col items-center justify-center gap-4 p-8 text-center">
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
