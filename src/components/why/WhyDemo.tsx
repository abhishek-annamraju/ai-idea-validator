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
  type LeftFrame,
  type RightFrame,
  type Stage,
} from "@/lib/whyDemo";

const SPEEDS = [1, 1.5, 2];

/** "1:05": a point in the timeline, in real time at 1×. */
function clock(t: number): string {
  const s = Math.round(t / BASE_RATE);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** One clock for both sides, ticking about ten times a second. */
function useClock() {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const now = useRef(0);
  useEffect(() => {
    // Reduced motion: open on the end state (you can still press play).
    if (prefersReducedMotion()) {
      now.current = DURATION;
      setT(DURATION);
    } else setPlaying(true);
  }, []);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (at: number) => {
      // "1×" is BASE_RATE of the scripted timeline (a calmer pace to read along).
      now.current = Math.min(DURATION, now.current + ((at - last) / 1000) * speed * BASE_RATE);
      last = at;
      setT((prev) => (Math.abs(prev - now.current) >= 0.1 || now.current >= DURATION ? now.current : prev));
      if (now.current >= DURATION) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const hide = () => document.hidden && setPlaying(false);
    document.addEventListener("visibilitychange", hide);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playing, speed]);
  const seek = useCallback((to: number) => {
    const at = Math.max(0, Math.min(DURATION, to));
    now.current = at;
    setT(at);
  }, []);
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
          {right.finished && (
            <Compare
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
function Compare({ onReplay }: { onReplay: () => void }) {
  return (
    <section aria-label="The difference" className="absolute inset-0 z-50 grid animate-fadein place-items-center bg-[#10161f]/75 p-2 backdrop-blur-sm sm:p-6">
      <div className="scroll-slim max-h-full w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/15 bg-[#161d28]/95 p-3 shadow-lift sm:rounded-3xl sm:p-6">
        <div className="grid grid-cols-2 gap-2 sm:gap-4">
          <div className="rounded-xl border border-white/10 bg-white/5 p-2 sm:rounded-2xl sm:p-4">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-coral sm:text-[11px]">Regular AI chat</p>
            <ul className="mt-1 space-y-0.5 text-[10px] text-paper/80 sm:mt-2 sm:space-y-1.5 sm:text-base">
              {FINAL.compare.left.map((x, i) => (
                <li key={x} className={`flex gap-1.5 ${i > 3 ? "hidden sm:flex" : ""}`}>
                  <span aria-hidden className="text-coral">✕</span>
                  {x}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-teal/40 bg-teal/10 p-2 sm:rounded-2xl sm:p-4">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-teal sm:text-[11px]">Entrepreneurial Investigator</p>
            <ul className="mt-1 space-y-0.5 text-[10px] text-paper/90 sm:mt-2 sm:space-y-1.5 sm:text-base">
              {FINAL.compare.right.map((x, i) => (
                <li key={x} className={`flex gap-1.5 ${i > 3 ? "hidden sm:flex" : ""}`}>
                  <span aria-hidden className="text-teal">✓</span>
                  {x}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-3 text-center font-display text-sm font-semibold leading-snug sm:mt-6 sm:text-3xl">
          {FINAL.line[0]}
          <br />
          <span className="text-amber">{FINAL.line[1]}</span>
        </p>
        <p className="mt-1 text-center text-[10px] text-paper/55 sm:text-base">{FINAL.alt}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2 sm:mt-5 sm:gap-3">
          <Link href="/new" className="btn-primary !px-3 !py-2 text-xs sm:!px-5 sm:!py-2.5 sm:text-sm">
            Start investigating your idea →
          </Link>
          <button onClick={onReplay} className="btn border border-white/20 !px-3 !py-2 text-xs text-paper hover:bg-white/10 sm:!px-5 sm:!py-2.5 sm:text-sm">
            ↺ Watch again
          </button>
        </div>
        <p className="mt-2 text-center text-[9px] text-paper/40 sm:text-[11px]">{ILLUSTRATIVE}</p>
      </div>
    </section>
  );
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

function LeftSide({ f }: { f: LeftFrame }) {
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
          {LEFT.end[0]}
          <br />
          {LEFT.end[1]}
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

function RightSide({ f }: { f: RightFrame }) {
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
        {f.final ? (
          <FinalCard />
        ) : stage ? (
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
          </div>
        )}
      </div>

      {/* From a broad idea → to a clearer concept → with a plan */}
      {f.band && (
        <div className="animate-fadein">
          <Band f={f} />
        </div>
      )}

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

function FinalCard() {
  const S = FINAL.structured;
  const rows: [string, string, boolean?][] = [
    ["💡 Idea", S.idea],
    ["🎯 For", S.forWhom],
    ["🔥 Problem", S.problem],
    ["⚙️ Solution", S.solution, true],
  ];
  return (
    <div className="scroll-slim max-h-full w-full max-w-xl animate-risein overflow-y-auto rounded-2xl bg-paper/95 text-ink shadow-lift sm:rounded-3xl">
      <p className="border-b border-stone/70 bg-gradient-to-br from-indigo-soft/70 via-paper to-amber-soft/60 px-2.5 py-1.5 text-[8px] font-bold uppercase tracking-[0.14em] text-indigo-deep sm:px-5 sm:py-2.5 sm:text-[11px]">
        📋 Structured · everything in 5 mins
      </p>
      <dl className="divide-y divide-stone/60 [&>div]:sm:py-1">
        {rows.map(([k, v, hyp]) => (
          <div key={k} className="grid grid-cols-[3.6rem_1fr] items-baseline gap-1.5 px-2.5 py-1 sm:grid-cols-[6.5rem_1fr] sm:gap-3 sm:px-5 sm:py-1.5">
            <dt className="text-[8px] font-bold uppercase tracking-wide text-navy/50 sm:text-[11px]">{k}</dt>
            <dd className="text-[10px] font-medium leading-snug sm:text-sm">
              {v}
              {hyp && <span className="ml-1.5 inline-block whitespace-nowrap rounded border border-dashed border-indigo/50 bg-indigo-soft/70 px-1 text-[7px] font-bold uppercase tracking-wide text-indigo-deep sm:text-[9px]">△ Hypothesis</span>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-1.5 border-t border-stone/70 px-2.5 py-1.5 sm:grid-cols-2 sm:gap-3 sm:px-5 sm:py-2.5">
        <div>
          <p className="text-[8px] font-bold uppercase tracking-wide text-[#3B5744] sm:text-[11px]">🧠 What we&apos;ve learned</p>
          <ul className="text-[9px] leading-snug text-ink/85 sm:text-xs">
            {S.learned.slice(0, 2).map((x, i) => (
              <li key={x}>
                {i + 1}. {x}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-[8px] font-bold uppercase tracking-wide text-coral sm:text-[11px]">⚠️ Still unknown</p>
          <ul className="text-[9px] leading-snug text-ink/85 sm:text-xs">
            {FINAL.unknowns.slice(0, 2).map((x) => (
              <li key={x}>? {x}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="mx-2.5 mb-2 rounded-xl border border-indigo/30 bg-indigo-soft/70 px-2 py-1 sm:mx-5 sm:mb-3 sm:px-3 sm:py-2">
        <p className="text-[8px] font-bold uppercase tracking-wide text-indigo-deep sm:text-[11px]">🎯 Next thing to figure out</p>
        <p className="text-[9.5px] font-medium leading-snug sm:text-sm">{FINAL.next}</p>
      </div>
    </div>
  );
}

function Band({ f }: { f: RightFrame }) {
  const now = f.evolution >= 0 ? STAGES[f.evolution].evolution : "Not investigated yet";
  return (
    <div className="relative z-10 mx-1.5 mb-1 rounded-2xl bg-[#1d2733]/90 p-1.5 text-paper shadow-lift backdrop-blur sm:mx-4 sm:mb-2 sm:p-2">
      <div className="grid gap-1.5 sm:grid-cols-[0.9fr_auto_1.3fr_1.1fr] sm:items-stretch sm:gap-2">
        <div className="hidden rounded-xl bg-paper/95 p-2 text-ink sm:block">
          <p className="text-[10px] font-bold uppercase tracking-wide text-navy/55">From a broad idea…</p>
          <p className="mt-0.5 text-xs leading-snug">
            {RIGHT.original} <span aria-hidden>💡</span>
          </p>
        </div>
        <span aria-hidden className="hidden self-center text-xl text-paper/70 sm:block">
          →
        </span>
        <div className="rounded-xl border border-teal/60 bg-teal-soft/95 p-1.5 text-ink sm:p-2">
          <p className="text-[8px] font-bold uppercase tracking-wide text-[#276B68] sm:text-[10px]">
            To a clearer concept {f.evolution >= 0 && <span className="font-medium normal-case tracking-normal text-navy/55">· v{f.evolution + 2}, after {STAGES[f.evolution].trail}</span>}
          </p>
          <p key={now} className="animate-fadein text-[9.5px] font-semibold leading-snug sm:text-[13px] lg:text-sm">
            {now}
          </p>
        </div>
        <div className="rounded-xl bg-paper/95 p-1.5 text-ink sm:p-2">
          <p className="text-[8px] font-bold uppercase tracking-wide text-navy/55 sm:text-[10px]">
            With a plan <span className="font-medium normal-case tracking-normal sm:hidden">· {f.done}/{STAGES.length}</span>
          </p>
          <ul className="hidden grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] leading-tight sm:grid">
            {STAGES.map((s, i) => (
              <li key={s.key} className={`flex min-w-0 items-center gap-1 whitespace-nowrap transition-colors duration-500 ${i < f.done ? "text-ink" : "text-navy/35"}`}>
                <span aria-hidden className={i < f.done ? "text-moss" : ""}>
                  {i < f.done ? "✔" : "○"}
                </span>
                <span className="truncate">{s.plan}</span>
              </li>
            ))}
          </ul>
          <div className="mt-0.5 flex gap-0.5 sm:hidden" aria-hidden>
            {STAGES.map((s, i) => (
              <span key={s.key} className={`h-1.5 flex-1 rounded-full ${i < f.done ? "bg-moss" : "bg-stone"}`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ——— Bits ——————————————————————————————————————————————————————————————

function Title({ icon, title, subtitle, tone, children }: { icon: string; title: string; subtitle: string; tone: "cold" | "warm"; children?: React.ReactNode }) {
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

function Avatar({ id, size }: { id: string; size: keyof typeof AVATAR }) {
  const c = CAST_BY_ID[id];
  return (
    <span className={`block overflow-hidden rounded-full border-2 border-paper/90 bg-gradient-to-b from-[#F6C9A4] to-[#FBE3CF] shadow-lift ${AVATAR[size]}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={buddySprite(id, c?.moods.greeting)} alt={c?.name ?? id} className="h-full w-full object-cover object-top" />
    </span>
  );
}
