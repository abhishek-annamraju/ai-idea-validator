"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { buddySprite, CAST_BY_ID } from "@/lib/buddies";
import { prefersReducedMotion } from "@/components/ChatBits";
import {
  DURATION,
  FINAL,
  IDEA,
  ILLUSTRATIVE,
  LEFT,
  RIGHT,
  STAGES,
  THINGS_LINES,
  DEFAULT_SPEED,
  BASE_RATE,
  RIGHT_T,
  TOTAL_LABEL,
  leftAt,
  timeLabel,
  rightAt,
  compareAt,
  COMPARE_HEAD,
  DIFFERENCES,
  type CompareFrame,
  type Difference,
  type LeftFrame,
  type RightFrame,
  type Stage,
} from "@/lib/whyDemo";

export const SPEEDS = [1, 1.5, 2];

/** "1:05": a point in the timeline, in real time at 1×. */
export function clock(t: number): string {
  const s = Math.round(t / BASE_RATE);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** One clock for both sides, ticking about ten times a second. */
export function useClock(duration = DURATION) {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const now = useRef(0);
  useEffect(() => {
    // Reduced motion: open on the end state (you can still press play).
    if (prefersReducedMotion()) {
      now.current = duration;
      setT(duration);
    } else setPlaying(true);
  }, [duration]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (at: number) => {
      // "1×" is BASE_RATE of the scripted timeline (a calmer pace to read along).
      now.current = Math.min(duration, now.current + ((at - last) / 1000) * speed * BASE_RATE);
      last = at;
      setT((prev) => (Math.abs(prev - now.current) >= 0.1 || now.current >= duration ? now.current : prev));
      if (now.current >= duration) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const hide = () => document.hidden && setPlaying(false);
    document.addEventListener("visibilitychange", hide);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playing, speed, duration]);
  const seek = useCallback((to: number) => {
    const at = Math.max(0, Math.min(duration, to));
    now.current = at;
    setT(at);
  }, [duration]);
  return { t, playing, setPlaying, speed, setSpeed, seek };
}

/**
 * "Why this investigator?": the same idea, side by side. On the left a regular
 * AI chat piles on questions; on the right, one perspective at a time changes
 * the question. Everything shown is an illustrative, scripted demo.
 */
export function WhyDemo() {
  const { t, playing, setPlaying, speed, setSpeed, seek } = useClock();
  const left = leftAt(t);
  const right = rightAt(t);
  const compare = compareAt(t);
  const ended = t >= DURATION;

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#10161f] text-paper">
      {/* Controls */}
      <div className="z-40 shrink-0 border-b border-white/10 bg-[#10161f]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-2 px-3 py-2 sm:px-5">
          <Link href="/" aria-label="Home" className="rounded-full px-2 py-1.5 text-sm text-paper/75 hover:bg-white/10 hover:text-paper sm:px-3">
            ←<span className="hidden sm:inline"> Home</span>
          </Link>
          <p className="mr-auto min-w-0 truncate font-display text-sm font-semibold sm:text-lg">
            Why this investigator? <span className="hidden font-sans text-[11px] font-normal text-paper/45 lg:inline">· {ILLUSTRATIVE}</span>
          </p>
          <button
            onClick={() => {
              if (ended) seek(0);
              setPlaying(!playing || ended);
            }}
            className="rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? "⏸" : "▶"}
            <span className="hidden sm:inline"> {playing ? "Pause" : ended ? "Play again" : t === 0 ? "Play anyway" : "Play"}</span>
          </button>
          <button
            onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
            className={`rounded-full px-3 py-1.5 text-sm tabular-nums ${speed > 1 ? "bg-amber text-ink" : "bg-white/10 hover:bg-white/20"}`}
            aria-label={`Speed ${speed}×`}
          >
            ⏩ {speed}×
          </button>
          <button
            onClick={() => {
              seek(0);
              setPlaying(true);
            }}
            aria-label="Replay" className="rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
          >
            ↺<span className="hidden sm:inline"> Replay</span>
          </button>
          <button
            onClick={() => {
              seek(DURATION);
              setPlaying(false);
            }}
            className="hidden rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 sm:inline-flex"
          >
            Skip to the end
          </button>
        </div>
        {/* The timeline: drag to any moment (times are at 1×) */}
        <div className="mx-auto flex max-w-[1400px] items-center gap-2 px-3 pb-1.5 sm:gap-3 sm:px-5">
          <span className="w-9 shrink-0 text-right font-mono text-[10px] tabular-nums text-paper/55 sm:text-xs">{clock(t)}</span>
          <div className="relative h-4 flex-1">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/15">
              <div className="h-full rounded-full bg-gradient-to-r from-coral via-amber to-teal" style={{ width: `${(t / DURATION) * 100}%` }} />
            </div>
            {/* Where the investigation starts */}
            <span aria-hidden className="pointer-events-none absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 rounded bg-paper/50" style={{ left: `${(RIGHT_T.start / DURATION) * 100}%` }} title="The investigation starts" />
            <input
              type="range"
              min={0}
              max={DURATION}
              step={0.1}
              value={t}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Move to a point in the demo"
              aria-valuetext={`${clock(t)} of ${clock(DURATION)}`}
              className="why-scrub absolute inset-0 h-4 w-full cursor-pointer appearance-none bg-transparent"
            />
          </div>
          <span className="w-9 shrink-0 font-mono text-[10px] tabular-nums text-paper/40 sm:text-xs">{clock(DURATION)}</span>
        </div>
      </div>

      {/* The two sides, in one screen: first the regular chat, then the investigation */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1400px] flex-1 px-1.5 py-1.5 sm:px-4 sm:py-3">
        <div className="relative grid h-full w-full grid-cols-2 overflow-hidden rounded-2xl shadow-lift sm:rounded-3xl">
          <LeftSide f={left} />
          <RightSide f={right} />
          {/* The seam, and VS */}
          <div aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 rotate-[1.5deg] bg-gradient-to-b from-white/0 via-amber/80 to-white/0 shadow-[0_0_18px_4px_rgba(229,168,75,0.5)]" />
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-30 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-amber bg-[#1a1f2b] font-display text-sm font-bold text-amber shadow-[0_0_24px_6px_rgba(229,168,75,0.45)] sm:h-16 sm:w-16 sm:text-2xl">
            VS
          </div>
          {compare.show && (
            <Compare
              c={compare}
              onReplay={() => {
                seek(0);
                setPlaying(true);
              }}
            />
          )}
        </div>
      </div>
    </main>
  );
}

/** The difference, over both sides once they've played. */
/** The comparison the video ends on: eight differences, one row at a time, then the point. */
function Compare({ c, onReplay }: { c: CompareFrame; onReplay: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // On a small screen the newest row scrolls into view as it arrives.
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-row="${c.rows - 1}"]`);
    if (el && box.current && box.current.scrollHeight > box.current.clientHeight) el.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [c.rows]);
  return (
    <section aria-label="The difference" className="absolute inset-0 z-50 flex animate-fadein items-stretch justify-center bg-[#10161f]/80 p-1.5 backdrop-blur-sm sm:p-4">
      <div ref={box} className="scroll-slim flex max-h-full w-full max-w-5xl flex-col overflow-y-auto rounded-2xl bg-gradient-to-b from-[#f6f7fb] to-[#eef1f8] p-2 text-ink shadow-lift sm:rounded-3xl sm:p-4 [@media(max-height:820px)]:sm:p-2.5">
        {/* The two approaches */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-1.5 sm:gap-3">
          <div className="rounded-xl border border-stone/80 bg-white/70 px-2 py-1.5 text-center sm:rounded-2xl sm:px-4 sm:py-2 [@media(max-height:820px)]:sm:py-1">
            <p className="font-display text-[11px] font-semibold sm:text-xl [@media(max-height:820px)]:sm:text-base">💬 {COMPARE_HEAD.general.title}</p>
            <p className="text-[8.5px] leading-tight text-navy/60 sm:text-xs">{COMPARE_HEAD.general.line}</p>
          </div>
          <span aria-hidden className="self-center font-display text-xs font-bold text-navy/40 sm:text-lg">
            vs
          </span>
          <div className="rounded-xl border border-indigo/25 bg-indigo-soft/60 px-2 py-1.5 text-center sm:rounded-2xl sm:px-4 sm:py-2 [@media(max-height:820px)]:sm:py-1">
            <p className="font-display text-[11px] font-semibold text-indigo-deep sm:text-xl [@media(max-height:820px)]:sm:text-base">✦ {COMPARE_HEAD.investigator.title}</p>
            <p className="text-[8.5px] leading-tight text-navy/65 sm:text-xs">{COMPARE_HEAD.investigator.line}</p>
          </div>
        </div>

        {/* The eight differences */}
        <ol className="mt-1.5 space-y-1 sm:mt-3 sm:space-y-1.5 [@media(max-height:820px)]:sm:mt-2 [@media(max-height:820px)]:sm:space-y-1">
          {DIFFERENCES.map((d, i) => (
            <li
              key={d.key}
              data-row={i}
              className={`grid grid-cols-[1fr_auto_1fr] items-stretch gap-1 transition-all duration-500 sm:grid-cols-[8.75rem_1fr_auto_1fr] sm:gap-2 ${i < c.rows ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0"}`}
            >
              <span className={`col-span-3 flex items-center gap-1.5 sm:col-span-1 ${ROW_TONE[i % ROW_TONE.length]} rounded-full px-1.5 py-0.5 sm:rounded-xl sm:px-2`}>
                <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white/80 font-display text-[9px] font-bold sm:h-7 sm:w-7 sm:text-base">{i + 1}</span>
                <span className="text-[9px] font-semibold sm:text-sm">{d.label}</span>
              </span>
              <div className="flex min-h-[2rem] items-center justify-between gap-2 rounded-lg bg-white/75 px-2 py-1 shadow-sm sm:min-h-[2.9rem] sm:rounded-xl sm:px-3 [@media(max-height:820px)]:sm:min-h-[2.35rem] [@media(max-height:820px)]:sm:py-0.5">
                <p className="text-[9.5px] font-semibold leading-tight text-ink/80 sm:text-[15px] [@media(max-height:820px)]:sm:text-sm">{d.general}</p>
                <span className="hidden shrink-0 origin-right sm:block [@media(max-height:820px)]:scale-90">
                  <Mini k={d.key} side="general" />
                </span>
              </div>
              <span aria-hidden className="self-center text-xs text-navy/35 sm:text-xl">
                →
              </span>
              <div className="flex min-h-[2rem] items-center justify-between gap-2 rounded-lg border border-indigo/15 bg-white px-2 py-1 shadow-sm sm:min-h-[2.9rem] sm:rounded-xl sm:px-3 [@media(max-height:820px)]:sm:min-h-[2.35rem] [@media(max-height:820px)]:sm:py-0.5">
                <p className="text-[9.5px] font-bold leading-tight text-ink sm:text-[15px] [@media(max-height:820px)]:sm:text-sm">{d.investigator}</p>
                <span className="hidden shrink-0 origin-right sm:block [@media(max-height:820px)]:scale-90">
                  <Mini k={d.key} side="investigator" />
                </span>
              </div>
            </li>
          ))}
        </ol>

        {c.line && (
          <p className="mt-2 animate-risein text-center font-display text-xs font-semibold leading-snug sm:mt-3 sm:text-2xl [@media(max-height:820px)]:sm:mt-2 [@media(max-height:820px)]:sm:text-lg">
            {FINAL.line[0]} <span className="text-indigo-deep">{FINAL.line[1]}</span>
          </p>
        )}
        {c.cta && (
          <div className="mt-2 flex animate-fadein flex-wrap items-center justify-center gap-2 sm:mt-3 sm:gap-3 [@media(max-height:820px)]:sm:mt-1.5">
            <Link href="/new" className="btn-primary !px-3 !py-2 text-xs sm:!px-5 sm:!py-2.5 sm:text-sm">
              Start investigating your idea →
            </Link>
            <button onClick={onReplay} className="btn border border-stone bg-white !px-3 !py-2 text-xs text-ink hover:bg-stone/40 sm:!px-5 sm:!py-2.5 sm:text-sm">
              ↺ Watch again
            </button>
            <span className="w-full text-center text-[9px] text-navy/45 sm:text-[11px]">{ILLUSTRATIVE}</span>
          </div>
        )}
      </div>
    </section>
  );
}

const ROW_TONE = ["bg-coral-soft text-[#8A3B2E]", "bg-indigo-soft text-indigo-deep", "bg-teal-soft text-[#276B68]", "bg-moss-soft text-[#3B5744]", "bg-amber-soft text-[#7A5418]", "bg-indigo-soft text-indigo-deep", "bg-coral-soft text-[#8A3B2E]", "bg-teal-soft text-[#276B68]"];

/** Tiny faces for the illustrations. */
function Face({ id, ring = "ring-white" }: { id: string; ring?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={buddySprite(id, undefined)} alt="" aria-hidden className={`h-6 w-6 rounded-full bg-indigo-soft object-cover object-top ring-2 ${ring}`} />
  );
}
const Lines = ({ n = 2, w = "w-8" }: { n?: number; w?: string }) => (
  <span className="flex flex-col gap-0.5">
    {Array.from({ length: n }, (_, i) => (
      <span key={i} className={`h-1 rounded-full bg-navy/15 ${i ? "w-5" : w}`} />
    ))}
  </span>
);
const Chip = ({ children, tone = "bg-stone/60 text-navy/70" }: { children: React.ReactNode; tone?: string }) => (
  <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[9px] font-medium ${tone}`}>{children}</span>
);

/** A small picture for each side of each difference (after the reference: glanceable, never text-heavy). */
function Mini({ k, side }: { k: Difference["key"]; side: "general" | "investigator" }) {
  const g = side === "general";
  switch (k) {
    case "context":
      return g ? (
        <span className="flex gap-1.5">
          {["mira", "arjun", "iyer"].map((id) => (
            <span key={id} className="flex items-center gap-0.5 rounded-md bg-stone/40 p-0.5">
              <Face id={id} />
              <Lines n={2} w="w-4" />
            </span>
          ))}
        </span>
      ) : (
        <span className="flex items-center gap-1">
          {["bg-indigo-soft", "bg-amber-soft", "bg-teal-soft", "bg-coral-soft"].map((b) => (
            <span key={b} className={`h-4 w-5 rounded ${b}`} />
          ))}
          <span className="h-px w-3 bg-indigo/50" />
          <span className="grid h-6 w-6 place-items-center rounded-full bg-indigo text-[11px] text-white">✦</span>
        </span>
      );
    case "questions":
      return g ? (
        <span className="flex items-center gap-1 rounded-lg bg-stone/40 px-1.5 py-1">
          <span className="grid h-4 w-4 place-items-center rounded-full bg-indigo text-[9px] font-bold text-white">?</span>
          <Lines n={2} w="w-10" />
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <span className="font-bold text-teal">?</span>
          <span className="font-bold text-navy/40">?</span>
          <span className="font-bold text-coral">?</span>
          <span className="text-navy/40">→</span>
          <span className="flex flex-col gap-0.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="flex items-center gap-0.5">
                <span className="h-1.5 w-1.5 rounded-full border border-indigo/60" />
                <span className="h-1 w-6 rounded-full bg-navy/15" />
              </span>
            ))}
          </span>
        </span>
      );
    case "synthesis":
      return g ? (
        <span className="relative block h-7 w-20">
          <span className="absolute left-0 top-1 h-3.5 w-5 -rotate-6 rounded-sm bg-amber/70" />
          <span className="absolute left-7 top-0 h-3.5 w-5 rotate-3 rounded-sm bg-coral/60" />
          <span className="absolute left-4 top-3.5 h-3.5 w-5 rotate-2 rounded-sm bg-teal/60" />
          <span className="absolute left-14 top-2.5 h-3.5 w-5 -rotate-3 rounded-sm bg-amber/50" />
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <span className="flex flex-col gap-0.5">
            <Face id="naya" />
            <Face id="rohan" />
          </span>
          <span className="grid h-6 w-6 place-items-center rounded-full bg-amber-soft text-sm">💡</span>
          <span className="flex flex-col gap-0.5">
            <Face id="leela" />
            <Face id="nia" />
          </span>
        </span>
      );
    case "structure":
      return g ? (
        <span className="flex flex-col gap-0.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="flex items-center gap-1 rounded-md bg-stone/50 px-1 py-0.5" style={{ marginLeft: i * 6 }}>
              <span className="h-2 w-2 rounded-full bg-navy/25" />
              <span className="h-1 w-8 rounded-full bg-navy/20" />
            </span>
          ))}
        </span>
      ) : (
        <span className="flex items-center gap-1.5 rounded-md bg-indigo-soft/50 p-1">
          <span className="flex flex-col gap-0.5">
            <span className="h-1 w-8 rounded-full bg-coral/60" />
            <span className="h-1 w-6 rounded-full bg-indigo/60" />
            <span className="h-1 w-7 rounded-full bg-teal/60" />
          </span>
          <span className="h-5 w-5 rounded-full border-[3px] border-indigo border-r-teal border-t-amber" />
        </span>
      );
    case "perspectives":
      return g ? (
        <span className="flex items-end gap-1">
          <span className="mb-2"><Face id="kai" /></span>
          <Face id="arjun" />
          <span className="mb-3"><Face id="asha" /></span>
          <span className="mb-1"><Face id="clara" /></span>
        </span>
      ) : (
        <span className="flex gap-1">
          {["mira", "iyer", "arjun", "daniel", "naya"].map((id) => (
            <Face key={id} id={id} ring="ring-indigo/30" />
          ))}
        </span>
      );
    case "focus":
      return g ? (
        <span className="flex flex-col items-end gap-0.5">
          <Chip tone="bg-indigo-soft text-indigo-deep">Act as a customer…</Chip>
          <Chip tone="bg-indigo-soft text-indigo-deep">Be more critical…</Chip>
        </span>
      ) : (
        <span className="flex items-center gap-1 rounded-md bg-amber-soft/60 px-1.5 py-1">
          <span className="text-sm">💡</span>
          <Lines n={2} w="w-9" />
        </span>
      );
    case "challenge":
      return g ? (
        <span className="flex items-center gap-1">
          <span className="text-base">🤖</span>
          <Chip tone="bg-moss-soft text-[#3B5744]">That&apos;s a great idea!</Chip>
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <span className="text-base">🤖</span>
          <Chip tone="bg-amber-soft text-[#7A5418]">⚠ Weak assumption</Chip>
        </span>
      );
    case "behavior":
      return g ? (
        <span className="flex items-center gap-1">
          <span className="text-base">🤖</span>
          <Chip>I agree with you!</Chip>
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <span className="text-base">🛡️</span>
          <Chip tone="bg-indigo-soft text-indigo-deep">Here&apos;s another view…</Chip>
        </span>
      );
  }
}

// ——— Left: a regular AI chat ————————————————————————————————————————————

/** Where the sticky notes land: around you, piling over the books and the chat, not over your face. */
const STICKY_SPOTS = [
  { l: "31%", b: "44%", r: -6 },
  { l: "1%", b: "26%", r: 7 },
  { l: "32%", b: "29%", r: 5 },
  { l: "12%", b: "4%", r: -4 },
  { l: "34%", b: "14%", r: -8 },
  { l: "0%", b: "58%", r: -5 },
  { l: "40%", b: "2%", r: 6 },
  { l: "22%", b: "60%", r: 4 },
];

const BOOK_TINTS = ["#2f4a73", "#3b5b52", "#6b3d3d", "#3f3f6e", "#5a4a2e", "#304a5a", "#51365c"];

/** Shared with "Why this investigator? 2" (which gives it its own ending line). */
export function LeftSide({ f, end = LEFT.end }: { f: LeftFrame; end?: readonly [string, string] | readonly string[] }) {
  const shownQuestions = LEFT.questions.slice(0, f.questions);
  return (
    <section aria-label={LEFT.title} className="relative overflow-hidden">
      {/* A cold, dim room */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/scenes/living-room.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover [filter:grayscale(0.75)_brightness(0.42)_contrast(1.1)]" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#1b2536]/70 via-[#1b2536]/40 to-[#101722]/80" />

      <Title icon="💬" title={LEFT.title} subtitle={LEFT.subtitle} tone="cold">
        {f.user && <Clock f={f} />}
      </Title>

      {/* Branches: directions multiplying behind everything */}
      <div aria-hidden className="absolute inset-0">
        {LEFT.branches.slice(0, f.branches).map((b, i) => {
          const x = (i * 37) % 88;
          const y = 22 + ((i * 53) % 60);
          return (
            <span
              key={b}
              className="absolute animate-drift rounded-full border border-white/20 bg-white/10 px-1.5 py-0.5 text-[8px] font-bold tracking-wider text-paper/60 sm:px-2 sm:text-[10px]"
              style={{ left: `${x}%`, top: `${y}%`, ["--r" as string]: `${((i * 13) % 20) - 10}deg`, animationDelay: `${(i % 5) * -0.9}s` }}
            >
              {b}
            </span>
          );
        })}
      </div>

      {/* You, with your idea */}
      {f.user && (
        <div className="absolute left-[3%] top-[17%] z-10 w-[44%] animate-bubblein rounded-2xl bg-paper px-1.5 py-1 text-[8.5px] leading-snug text-ink shadow-lift sm:rounded-3xl sm:px-4 sm:py-3 sm:text-[15px]">
          <Streamed text={IDEA} words={f.userWords} />
          <span aria-hidden className="absolute -bottom-2 left-8 h-4 w-4 rotate-45 bg-paper" />
        </div>
      )}
      <div className="absolute bottom-[10%] left-[4%] z-10 h-[34%] w-[40%] sm:bottom-[12%] sm:h-[42%]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={f.face} src={buddySprite("nox", f.face)} alt="You, getting more and more overwhelmed" className="absolute bottom-0 left-1/2 h-full -translate-x-1/2 animate-fadein object-contain" />
        {Array.from({ length: f.scribbles }).map((_, i) => (
          <span
            key={i}
            aria-hidden
            className="absolute animate-pop font-display text-lg font-bold text-paper/70 sm:text-3xl"
            style={{ left: `${10 + ((i * 29) % 80)}%`, top: `${-8 + ((i * 17) % 30)}%`, transform: `rotate(${((i * 23) % 40) - 20}deg)` }}
          >
            ?
          </span>
        ))}
      </div>

      {/* Books piling up */}
      <div aria-hidden className="absolute bottom-0 left-0 z-10 flex w-[42%] flex-col-reverse">
        {LEFT.books.slice(0, f.books).map((b, i) => (
          <span
            key={b}
            className="block animate-dropin truncate rounded-sm border-t border-white/20 px-1.5 py-0.5 text-[7px] font-semibold text-paper/85 shadow sm:px-3 sm:py-1 sm:text-xs"
            style={{ backgroundColor: BOOK_TINTS[i], marginLeft: `${(i * 7) % 14}%`, width: `${78 - ((i * 5) % 12)}%` }}
          >
            {b}
          </span>
        ))}
      </div>

      {/* The chat, on the right of this side */}
      <div className="absolute right-[3%] top-[17%] z-20 flex max-h-[46%] w-[52%] flex-col items-end gap-1 overflow-hidden sm:gap-1.5">
        {f.reply && (
          <div className="flex w-full animate-bubblein items-start gap-1.5 rounded-2xl bg-paper px-1.5 py-1 text-[8px] leading-snug text-ink shadow-lift sm:gap-2 sm:rounded-3xl sm:px-3 sm:py-2.5 sm:text-sm">
            <span aria-hidden className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-ink text-[8px] text-paper sm:h-6 sm:w-6 sm:text-xs">
              AI
            </span>
            <span>{LEFT.reply}</span>
          </div>
        )}
        <div className="flex w-full flex-col-reverse items-end gap-1 sm:gap-1.5">
          {[...shownQuestions].reverse().slice(0, 9).map((q, i) => (
            <span
              key={q}
              className={`max-w-full animate-bubblein rounded-full bg-paper/95 px-1.5 py-0.5 text-[7.5px] leading-tight text-ink shadow-card sm:mr-[var(--m)] sm:px-3 sm:py-1 sm:text-[13px] ${i > 4 ? "hidden sm:inline-block" : ""}`}
              style={{ ["--m" as string]: `${(q.length * 7) % 18}px` }}
            >
              {q}
            </span>
          ))}
        </div>
      </div>

      {/* "Here are 100 things to consider" */}
      {f.things && (
        <div className="absolute bottom-[9%] right-[3%] z-20 w-[52%] animate-risein rounded-2xl bg-paper/95 px-2 py-1.5 text-ink shadow-lift sm:rounded-3xl sm:px-4 sm:py-3">
          <p className="text-[8.5px] font-semibold leading-tight sm:text-sm">
            <span aria-hidden className="mr-1 inline-grid h-3.5 w-3.5 place-items-center rounded-full bg-ink align-middle text-[6px] text-paper sm:h-5 sm:w-5 sm:text-[10px]">
              AI
            </span>
            Here are <span className="text-coral">100</span> things to consider:
          </p>
          <ol className="mt-1 grid grid-cols-1 gap-x-3 text-[8px] leading-tight text-navy/80 sm:grid-cols-2 sm:text-[11px]">
            {LEFT.things.slice(0, f.thingsShown).map((x, i) => (
              <li key={x} className={i >= 5 ? "hidden sm:list-item" : ""}>
                {i + 1}. {x}
              </li>
            ))}
          </ol>
          {f.thingsShown >= THINGS_LINES && <p className="mt-0.5 animate-fadein text-[8px] text-navy/55 sm:text-[11px]">… and {100 - THINGS_LINES} more</p>}
        </div>
      )}

      {/* Sticky notes, slapped on */}
      {LEFT.stickies.slice(0, f.stickies).map((s, i) => {
        const at = STICKY_SPOTS[i % STICKY_SPOTS.length];
        return (
          <span
            key={s}
            className="absolute z-30 w-[34%] animate-slap bg-[#F7DD84] px-1.5 py-1 text-center font-display text-[8px] font-bold uppercase italic leading-tight text-ink shadow-lift sm:w-[22%] sm:px-3 sm:py-2 sm:text-sm"
            style={{ left: at.l, bottom: at.b, ["--r" as string]: `${at.r}deg`, transform: `rotate(${at.r}deg)` }}
          >
            {s}
          </span>
        );
      })}

      {/* Its turn is over: dimmed while the other side plays (the verdict stays readable) */}
      <div aria-hidden className={`pointer-events-none absolute inset-0 z-[35] bg-[#0b1018] transition-opacity duration-1000 ${f.dim ? "opacity-50" : "opacity-0"}`} />

      {/* The end */}
      {f.end && (
        <div className="absolute inset-x-[6%] bottom-[2%] z-40 animate-pop rounded-2xl border-2 border-white/40 bg-coral px-2 py-1.5 text-center font-display text-xs font-semibold leading-tight text-paper shadow-[0_0_30px_8px_rgba(217,108,95,0.45)] sm:inset-x-[18%] sm:rounded-3xl sm:py-3 sm:text-xl">
          {end[0]}
          <br />
          {end[1]}
        </div>
      )}
    </section>
  );
}

/** Time in the chat: ten minutes to overwhelmed, then hours of going round in circles. */
function Clock({ f }: { f: LeftFrame }) {
  return (
    <p
      aria-live="off"
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold tabular-nums shadow backdrop-blur sm:text-sm ${
        f.hoursLater ? "animate-pop border-coral/60 bg-coral text-paper" : "border-white/25 bg-[#1f2937]/85 text-paper/90"
      }`}
    >
      <span aria-hidden>⏱</span>
      {f.hoursLater ? "3 hours later…" : `${f.minutes} min in`}
    </p>
  );
}

// ——— Right: the investigation ——————————————————————————————————————————

/** Shared with "Why this investigator? 2" (which layers its extra details on top via `children`). */
export function RightSide({ f, children, afterOpener }: { f: RightFrame; children?: React.ReactNode; afterOpener?: React.ReactNode }) {
  const stage = f.stage >= 0 && f.stage < STAGES.length ? STAGES[f.stage] : undefined;
  return (
    <section aria-label={RIGHT.title} className="relative flex flex-col overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/scenes/sunset-terrace.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full scale-105 object-cover [filter:blur(3px)_brightness(0.55)_saturate(0.9)]" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#1b1320]/55 via-[#1b1320]/30 to-[#1b1320]/70" />

      <Title icon="👥" title={RIGHT.title} subtitle={f.subtitle ? RIGHT.subtitle : ""} tone="warm" />

      {f.waiting && <UpNext />}

      {/* The perspectives so far */}
      <div className={`relative z-10 mx-auto ${f.waiting ? "invisible" : ""} mt-1 flex min-h-[40px] max-w-full flex-wrap items-center justify-center gap-0.5 px-2 sm:min-h-[56px] sm:gap-1`}>
        {STAGES.slice(0, f.done).map((s, i) => (
          <span key={s.key} className="flex items-center gap-0.5 sm:gap-1">
            {i > 0 && (
              <span aria-hidden className="text-[9px] text-paper/70 sm:text-xs">
                →
              </span>
            )}
            <span className="flex animate-pop flex-col items-center">
              <Avatar id={s.people[0]} size="xs" />
              <span className="hidden text-[9px] font-semibold text-paper drop-shadow sm:block">{s.trail}</span>
            </span>
          </span>
        ))}
      </div>

      {/* On stage */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center overflow-hidden px-1.5 py-1 sm:px-5">
        {f.final ? null : stage ? (
          <div className="flex w-full flex-col items-center">
            {/* Past the researchers: the rest flash by (the label stays put while they do). */}
            {f.quick && <p className="mb-1.5 animate-fadein rounded-full bg-indigo/90 px-3 py-0.5 text-[10px] font-semibold text-paper shadow sm:mb-2 sm:text-sm">⏩ …and many more perspectives</p>}
            <StageCard key={stage.key} s={stage} f={f} />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-center">
            {f.user && (
              <div className="flex animate-bubblein items-end gap-1.5 sm:gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={buddySprite("nox", "dreamy")} alt="You, calm" className="h-16 object-contain sm:h-32" />
                <p className="max-w-[16rem] rounded-2xl rounded-bl-md bg-paper px-2 py-1.5 text-left text-[10px] text-ink shadow-lift sm:rounded-3xl sm:px-4 sm:py-3 sm:text-[15px]">
                  <Streamed text={IDEA} words={f.userWords} />
                </p>
              </div>
            )}
            {f.opener && <p className="animate-fadein font-display text-sm font-semibold text-paper drop-shadow sm:text-2xl">{RIGHT.opener}</p>}
            {f.opener && afterOpener}
          </div>
        )}
      </div>


      {/* Lenses */}
      <div className={`relative z-10 ${f.waiting ? "hidden" : ""} mx-1.5 mb-1.5 rounded-2xl bg-paper/90 px-1.5 py-1 shadow-card backdrop-blur sm:mx-4 sm:mb-3 sm:px-3 sm:py-2`}>
        {f.finished ? (
          <p className="animate-pop rounded-xl bg-indigo px-2 py-1 text-center font-display text-[10px] font-semibold leading-tight text-paper shadow-[0_0_24px_4px_rgba(98,87,217,0.45)] sm:py-2 sm:text-lg">
            {RIGHT.end[0]} {RIGHT.end[1]}
          </p>
        ) : (
          <>
            <p className="hidden text-center text-[11px] font-semibold text-navy/70 sm:block [@media(max-height:820px)]:!hidden">{RIGHT.lensesTitle}</p>
            <div className="mt-0.5 grid grid-cols-7 gap-0.5 text-center">
              {STAGES.map((s, i) => (
                <span key={s.key} className={`flex flex-col items-center transition-all duration-700 ${i < f.lenses ? "opacity-100" : "opacity-25 grayscale"}`}>
                  <span className="text-xs sm:text-xl" aria-hidden>
                    {s.lens.icon}
                  </span>
                  <span className="hidden text-[9px] leading-tight text-navy/75 lg:block [@media(max-height:820px)]:!hidden">{s.lens.label}</span>
                </span>
              ))}
            </div>
          </>
        )}
      </div>
      {children}
    </section>
  );
}

/** While the regular chat plays: the investigation is waiting its turn. */
function UpNext() {
  return (
    <div className="absolute inset-0 z-[5] grid place-items-center bg-[#1b1320]/55 px-3 backdrop-blur-[2px]">
      <div className="max-w-sm rounded-2xl border border-white/20 bg-[#2b2130]/80 p-3 text-center shadow-lift sm:rounded-3xl sm:p-5">
        <p className="font-display text-xs font-semibold text-paper sm:text-xl">Same idea. A different approach.</p>
        <p className="mt-0.5 text-[9px] text-paper/70 sm:text-sm">Up next, once the chat on the left is done…</p>
        <div className="mt-2 flex flex-wrap justify-center gap-0.5 opacity-60 grayscale sm:mt-3 sm:gap-1">
          {STAGES.map((s) => (
            <Avatar key={s.key} id={s.people[0]} size="xs" />
          ))}
        </div>
      </div>
    </div>
  );
}

function StageCard({ s, f }: { s: Stage; f: RightFrame }) {
  const n = s.people.length;
  return (
    <div className={`flex w-full max-w-lg flex-col items-center text-center ${f.quick ? "" : "animate-risein"}`}>
      {/* Who's here: one face, or a small group side by side */}
      <div className={`flex justify-center ${n > 1 ? "-space-x-2 sm:-space-x-3" : ""}`}>
        {s.people.map((id, i) => (
          <span key={id} className="animate-pop" style={{ animationDelay: `${i * (f.quick ? 0.05 : 0.2)}s`, zIndex: n - i }}>
            <Avatar id={id} size={n === 1 ? "lg" : n === 2 ? "md" : "sm"} />
          </span>
        ))}
      </div>
      {f.name && (
        <p className="mt-1.5 inline-flex animate-fadein flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl bg-ink/85 px-2 py-1 text-paper shadow sm:mt-2 sm:px-3 sm:py-1.5">
          <span className="font-display text-xs font-semibold sm:text-xl">{s.name}</span>
          <span className="rounded-full bg-amber px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-ink shadow-[0_0_14px_2px_rgba(229,168,75,0.55)] sm:px-3 sm:text-base">{s.role}</span>
        </p>
      )}
      {f.line && (
        <p className="mt-2 rounded-xl bg-paper px-2 py-1.5 text-[11px] font-medium leading-snug text-ink shadow-lift sm:mt-3 sm:rounded-2xl sm:px-5 sm:py-3 sm:text-xl">
          <Streamed text={s.line} words={f.words} caret={!f.discuss} />
        </p>
      )}
      {f.discuss && (
        <p className="mt-2 animate-fadein text-[9px] font-semibold uppercase tracking-[0.16em] text-paper/80 sm:mt-3 sm:text-xs">{s.voice === "I" ? "I'll" : "We'll"} discuss</p>
      )}
      {f.tags > 0 && (
        <div className="mt-1 flex flex-wrap justify-center gap-1 sm:gap-1.5">
          {s.tags.slice(0, f.tags).map((x) => (
            <span key={x} className="animate-pop rounded-full bg-teal-soft px-2 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-[#276B68] shadow sm:px-3 sm:py-1 sm:text-xs">
              {x}
            </span>
          ))}
        </div>
      )}
      {f.time && (
        <p className="mt-2 inline-flex animate-pop items-center gap-1.5 rounded-full border border-amber/60 bg-[#2b2130]/85 px-2 py-0.5 text-[9px] font-semibold leading-tight text-paper shadow-[0_0_16px_2px_rgba(229,168,75,0.35)] sm:mt-3 sm:px-4 sm:py-1.5 sm:text-base">
          <span aria-hidden>⏱</span>
          <span>
            In <span className="whitespace-nowrap font-bold text-amber">{timeLabel(s)}</span>, {s.promise}
          </span>
        </p>
      )}
    </div>
  );
}

export function Title({ icon, title, subtitle, tone, children }: { icon: string; title: string; subtitle: string; tone: "cold" | "warm"; children?: React.ReactNode }) {
  return (
    <div className="relative z-10 mx-auto flex flex-col items-center px-1.5 pt-2 text-center sm:pt-4">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
        <p className={`inline-flex items-center gap-1.5 rounded-xl border px-2 py-1 font-display text-[11px] font-semibold shadow-lift backdrop-blur sm:gap-3 sm:rounded-2xl sm:px-4 sm:py-2 sm:text-2xl ${tone === "cold" ? "border-white/25 bg-[#1f2937]/80 text-paper" : "border-amber/40 bg-[#2b2130]/75 text-paper"}`}>
          <span aria-hidden className="grid h-5 w-5 place-items-center rounded-lg bg-white/10 text-xs sm:h-9 sm:w-9 sm:text-lg">
            {icon}
          </span>
          {title}
        </p>
        {children}
      </div>
      {subtitle && <p className="mt-1 animate-fadein text-[9px] font-medium leading-tight text-paper drop-shadow sm:text-lg">{subtitle}</p>}
    </div>
  );
}

/** Text that types itself out, a word at a time (screen readers get it whole). */
function Streamed({ text, words, caret }: { text: string; words: number; caret?: boolean }) {
  const all = text.split(/\s+/);
  const typing = caret ?? words < all.length;
  return (
    <>
      <span className="sr-only">{text}</span>
      {all.slice(0, words).map((w, i) => (
        <span key={i} aria-hidden className="animate-fadein">
          {i > 0 ? " " : ""}
          {w}
        </span>
      ))}
      {typing && <span aria-hidden className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-caret bg-ink/60" />}
    </>
  );
}

const AVATAR = {
  xs: "h-6 w-6 sm:h-9 sm:w-9",
  sm: "h-10 w-10 sm:h-16 sm:w-16 lg:h-20 lg:w-20",
  md: "h-12 w-12 sm:h-20 sm:w-20 lg:h-24 lg:w-24",
  lg: "h-14 w-14 sm:h-24 sm:w-24 lg:h-28 lg:w-28",
} as const;

export function Avatar({ id, size }: { id: string; size: keyof typeof AVATAR }) {
  const c = CAST_BY_ID[id];
  return (
    <span className={`block overflow-hidden rounded-full border-2 border-paper/90 bg-gradient-to-b from-[#F6C9A4] to-[#FBE3CF] shadow-lift ${AVATAR[size]}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={buddySprite(id, c?.moods.greeting)} alt={c?.name ?? id} className="h-full w-full object-cover object-top" />
    </span>
  );
}
