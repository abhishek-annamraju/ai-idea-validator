"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { buddySprite, CAST_BY_ID } from "@/lib/buddies";
import { prefersReducedMotion } from "@/components/ChatBits";
import {
  COMPARE_T,
  DIFFERENCES,
  DURATION,
  FINAL,
  IDEA,
  ILLUSTRATIVE,
  LEFT,
  RIGHT,
  DEFAULT_SPEED,
  compareAt,
  leftAt,
  rightAt,
  type CompareFrame,
  type LeftFrame,
  type RightFrame,
} from "@/lib/whyDemo";

const SPEEDS = [1, 1.5, 2];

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
      now.current = Math.min(DURATION, now.current + ((at - last) / 1000) * speed);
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
    now.current = to;
    setT(to);
  }, []);
  return { t, playing, setPlaying, speed, setSpeed, seek };
}

/**
 * "Why this investigator?": a general AI with personas you prompt yourself, vs
 * an investigation. First the perspectives (left, then right), then the eight
 * differences one at a time, then the point. An illustrative, scripted demo.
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
        <div className="h-0.5 bg-white/10" aria-hidden>
          <div className="h-full bg-gradient-to-r from-coral via-amber to-teal transition-[width] duration-100" style={{ width: `${(t / DURATION) * 100}%` }} />
        </div>
      </div>

      {/* The two sides, in one screen: first the general AI, then the investigation; then the difference over both */}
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
              f={compare}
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

// ——— The difference ——————————————————————————————————————————————————————

/** The eight differences, one at a time (earlier ones fold into a line), then the point. */
function Compare({ f, onReplay }: { f: CompareFrame; onReplay: () => void }) {
  const shown = f.final ? DIFFERENCES.length : f.row + 1;
  return (
    <section aria-label="The difference" className="absolute inset-0 z-50 flex animate-fadein flex-col bg-[#10161f] px-2 py-2 sm:px-8 sm:py-5">
      <div className={`scroll-slim mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col overflow-y-auto ${f.final ? "justify-center" : ""}`}>
        {/* Who's who */}
        <div className="grid shrink-0 grid-cols-[1.1rem_1fr_1.5rem_1fr] items-end gap-x-1.5 border-b border-white/10 pb-1.5 sm:grid-cols-[1.75rem_1fr_3rem_1fr] sm:gap-x-3 sm:pb-2.5">
          <span />
          <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-coral sm:text-xs">General AI + Personas</p>
          <span className="text-center font-display text-[10px] text-paper/40 sm:text-sm">vs</span>
          <p className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-[0.14em] text-teal sm:text-xs">
            Entrepreneurial Investigator
            {!f.final && f.row >= 0 && (
              <span className="font-mono text-[9px] font-normal tracking-normal text-paper/40 sm:text-xs">
                {f.row + 1}/{DIFFERENCES.length}
              </span>
            )}
          </p>
        </div>

        <ol className="mt-1 space-y-0.5 sm:mt-2 sm:space-y-1">
          {DIFFERENCES.slice(0, shown).map((d, i) =>
            i === f.row && !f.final ? (
              <li key={d.general} className="grid animate-risein grid-cols-[1.1rem_1fr_1.5rem_1fr] items-start gap-x-1.5 rounded-xl border border-white/10 bg-white/[0.04] py-2 sm:grid-cols-[1.75rem_1fr_3rem_1fr] sm:gap-x-3 sm:rounded-2xl sm:py-4">
                <span className="pl-1 font-display text-sm font-semibold text-amber sm:pl-2 sm:text-2xl">{i + 1}</span>
                <div>
                  <p className="font-display text-sm font-semibold leading-tight text-paper/75 sm:text-3xl">{d.general}</p>
                  {f.lines && <p className="mt-1 animate-fadein text-[10px] leading-snug text-paper/55 sm:mt-2 sm:text-base">{d.generalLine}</p>}
                </div>
                <span aria-hidden className="relative mt-2 block h-0.5 overflow-visible sm:mt-4">
                  <span className={`absolute left-0 top-0 h-0.5 bg-amber transition-all duration-500 ${f.arrow ? "w-full" : "w-0"}`} />
                  {f.arrow && <span className="absolute -right-1 -top-[7px] animate-fadein text-sm text-amber sm:-top-[11px] sm:text-xl">▸</span>}
                </span>
                <div className={`transition-all duration-500 ${f.investigator ? "opacity-100" : "translate-x-2 opacity-0"}`}>
                  <p className="font-display text-sm font-semibold leading-tight text-paper [text-shadow:0_0_18px_rgba(63,167,163,0.55)] sm:text-3xl">
                    <span className="mr-1 text-teal">✓</span>
                    {d.investigator}
                  </p>
                  {f.lines && <p className="mt-1 animate-fadein text-[10px] leading-snug text-paper/85 sm:mt-2 sm:text-base">{d.investigatorLine}</p>}
                </div>
              </li>
            ) : (
              <li key={d.general} className="grid grid-cols-[1.1rem_1fr_1.5rem_1fr] items-center gap-x-1.5 py-0.5 text-[10px] sm:grid-cols-[1.75rem_1fr_3rem_1fr] sm:gap-x-3 sm:py-1 sm:text-base">
                <span className="pl-1 font-display text-paper/35 sm:pl-2">{i + 1}</span>
                <span className="text-paper/45">{d.general}</span>
                <span aria-hidden className="text-center text-amber/60">→</span>
                <span className="font-medium text-paper">
                  <span className="mr-1 text-teal">✓</span>
                  {d.investigator}
                </span>
              </li>
            ),
          )}
        </ol>

        {/* The point */}
        {f.final && (
          <div className="mt-3 flex animate-risein flex-col items-center text-center sm:mt-6">
            <p className="font-display text-base font-semibold leading-snug text-paper sm:text-4xl">
              {FINAL.line[0]}
              <br />
              <span className="text-amber [text-shadow:0_0_24px_rgba(229,168,75,0.45)]">{FINAL.line[1]}</span>
            </p>
            {f.sub && (
              <p className="mt-2 animate-fadein text-[11px] leading-snug text-paper/75 sm:mt-3 sm:text-lg">
                {FINAL.sub[0]}
                <br className="sm:hidden" /> {FINAL.sub[1]}
              </p>
            )}
            {f.sub && (
              <p className="mt-2 flex animate-fadein flex-wrap justify-center gap-x-1 gap-y-0.5 text-[9px] text-paper/50 sm:mt-3 sm:text-xs">
                {RIGHT.loop.map((s, i) => (
                  <span key={i}>
                    {i > 0 && <span className="mr-1 text-amber/60">→</span>}
                    {s}
                  </span>
                ))}
                <span className="text-amber/80">↺</span>
              </p>
            )}
            {f.cta && (
              <>
                <div className="mt-3 flex animate-fadein flex-wrap justify-center gap-2 sm:mt-5 sm:gap-3">
                  <Link href="/new" className="btn-primary !px-4 !py-2 text-xs sm:!px-5 sm:!py-2.5 sm:text-sm">
                    Start investigating your idea →
                  </Link>
                  <button onClick={onReplay} className="btn border border-white/20 !px-4 !py-2 text-xs text-paper hover:bg-white/10 sm:!px-5 sm:!py-2.5 sm:text-sm">
                    ↺ Watch again
                  </button>
                </div>
                <p className="mt-2 max-w-xl animate-fadein text-[9px] text-paper/45 sm:mt-3 sm:text-xs">{FINAL.positioning}</p>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ——— Left: a general AI, with personas you make up yourself ———————————————————

/** Where the persona notes land (around you, over the chat), and the smaller ones after them. */
const NOTE_SPOTS = [
  { l: "4%", t: "46%", r: -6 },
  { l: "30%", t: "40%", r: 5 },
  { l: "56%", t: "48%", r: -4 },
  { l: "12%", t: "63%", r: 7 },
  { l: "40%", t: "60%", r: -8 },
  { l: "68%", t: "64%", r: 4 },
  { l: "26%", t: "77%", r: -3 },
];

function LeftSide({ f }: { f: LeftFrame }) {
  const prompts = LEFT.personas.slice(0, f.personas);
  return (
    <section aria-label={LEFT.title} className="relative overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/scenes/living-room.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover [filter:grayscale(0.75)_brightness(0.42)_contrast(1.1)]" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#1b2536]/70 via-[#1b2536]/40 to-[#101722]/85" />

      <Title icon="💬" title={LEFT.title} subtitle={LEFT.subtitle} tone="cold" />

      {/* A new chat for every perspective: each one starts from zero */}
      {f.personas > 0 && (
        <div className="relative z-20 mx-auto mt-1 flex max-w-[96%] flex-wrap justify-center gap-0.5 sm:mt-2 sm:gap-1" aria-label="Separate chats">
          {prompts.map((p) => (
            <span key={p.note} className="animate-pop rounded-t-md border border-b-0 border-white/20 bg-[#1f2937]/90 px-1 py-px text-[7px] text-paper/75 sm:px-2 sm:py-0.5 sm:text-[11px]">
              💬 {p.note}
            </span>
          ))}
          <span className="rounded-t-md border border-dashed border-white/20 px-1 py-px text-[7px] text-paper/40 sm:px-2 sm:py-0.5 sm:text-[11px]">+ New chat</span>
        </div>
      )}

      {/* You, with your idea, and the prompts you keep writing */}
      <div className="relative z-10 mt-1 flex items-start gap-1 px-1.5 sm:mt-3 sm:gap-3 sm:px-5">
        {f.user && (
          <p className="w-[48%] animate-bubblein rounded-2xl bg-paper px-1.5 py-1 text-[8px] leading-snug text-ink shadow-lift sm:rounded-3xl sm:px-4 sm:py-2.5 sm:text-[14px]">
            <Streamed text={IDEA} words={f.userWords} />
          </p>
        )}
        <div className="flex flex-1 flex-col items-end gap-0.5 sm:gap-1">
          {[...prompts].reverse().slice(0, 4).map((p, i) => (
            <span key={p.note} className={`animate-bubblein rounded-full bg-indigo px-1.5 py-0.5 text-[7.5px] text-paper shadow-card sm:px-3 sm:py-1 sm:text-[13px] ${i > 0 ? "opacity-60" : ""}`}>
              {p.prompt}
            </span>
          ))}
          {f.personas > 0 && f.personas < LEFT.personas.length && (
            <span className="rounded-full bg-paper/80 px-2 py-0.5 text-[8px] text-navy/60 sm:text-xs" aria-hidden>
              <span className="animate-pulse">•••</span>
            </span>
          )}
        </div>
      </div>

      {/* You, keeping track of it all */}
      <div className="absolute bottom-[14%] left-[2%] z-10 h-[26%] w-[34%] sm:bottom-[13%] sm:h-[34%]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={f.face} src={buddySprite("nox", f.face)} alt="You, keeping track of every chat" className="absolute bottom-0 left-1/2 h-full -translate-x-1/2 animate-fadein object-contain" />
      </div>

      {/* The seven you think of: slapped on, faster and faster */}
      {prompts.map((p, i) => {
        const at = NOTE_SPOTS[i];
        return (
          <span
            key={p.note}
            className="absolute z-20 w-[30%] animate-slap bg-[#F7DD84] px-1 py-1 text-center font-display text-[8px] font-bold uppercase leading-tight text-ink shadow-lift sm:w-[24%] sm:px-3 sm:py-2.5 sm:text-lg"
            style={{ left: at.l, top: at.t, ["--r" as string]: `${at.r}deg`, transform: `rotate(${at.r}deg)` }}
          >
            {p.note}
          </span>
        );
      })}
      {/* …and the rest, too fast to read */}
      {LEFT.more.slice(0, f.more).map((m, i) => (
        <span
          key={m}
          className="absolute z-[21] animate-slap bg-[#F3E3A0] px-1 py-0.5 text-[6.5px] font-bold uppercase text-ink/80 shadow sm:px-2 sm:py-1 sm:text-[11px]"
          style={{ left: `${4 + ((i * 37) % 82)}%`, top: `${38 + ((i * 23) % 44)}%`, ["--r" as string]: `${((i * 17) % 24) - 12}deg`, transform: `rotate(${((i * 17) % 24) - 12}deg)` }}
        >
          {m}
        </span>
      ))}

      {f.manyMore && (
        <p className="absolute inset-x-0 top-[54%] z-30 flex justify-center">
          <span className="animate-pop rounded-2xl border border-amber/40 bg-[#0b1018]/90 px-2 py-1 font-display text-[11px] font-semibold text-amber shadow-[0_0_30px_6px_rgba(229,168,75,0.3)] sm:px-5 sm:py-2 sm:text-3xl">{LEFT.manyMore}</span>
        </p>
      )}

      {/* The loop you're in */}
      {f.loop > 0 && (
        <p className="absolute inset-x-1 bottom-[10%] z-40 flex flex-wrap justify-center gap-x-1 gap-y-0.5 rounded-xl bg-[#0b1018]/85 px-1.5 py-1 text-[7.5px] text-paper/85 sm:inset-x-[8%] sm:bottom-[13%] sm:px-3 sm:py-2 sm:text-sm">
          {LEFT.loop.slice(0, f.loop).map((s, i) => (
            <span key={i} className={`animate-fadein ${i === LEFT.loop.length - 1 ? "font-semibold text-coral" : ""}`}>
              {i > 0 && <span className="mr-1 text-paper/40">→</span>}
              {s}
            </span>
          ))}
        </p>
      )}

      {/* Its turn is over: dimmed while the other side plays */}
      <div aria-hidden className={`pointer-events-none absolute inset-0 z-[35] bg-[#0b1018] transition-opacity duration-1000 ${f.dim ? "opacity-50" : "opacity-0"}`} />

      {f.end && (
        <div className="absolute inset-x-[6%] bottom-[1.5%] z-40 animate-pop rounded-2xl border-2 border-white/40 bg-coral px-2 py-1 text-center font-display text-[10px] font-semibold leading-tight text-paper shadow-[0_0_30px_8px_rgba(217,108,95,0.45)] sm:inset-x-[16%] sm:rounded-3xl sm:py-2 sm:text-lg">
          {LEFT.end[0]} {LEFT.end[1]}
        </div>
      )}
    </section>
  );
}

// ——— Right: the investigation ———————————————————————————————————————————————

function RightSide({ f }: { f: RightFrame }) {
  const converged = f.understanding;
  return (
    <section aria-label={RIGHT.title} className="relative flex flex-col overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/scenes/sunset-terrace.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full scale-105 object-cover [filter:blur(3px)_brightness(0.55)_saturate(0.9)]" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#1b1320]/55 via-[#1b1320]/30 to-[#1b1320]/75" />

      <Title icon="👥" title={RIGHT.title} subtitle={converged ? RIGHT.subtitle : ""} tone="warm" />

      {f.waiting && <UpNext />}

      <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 px-1.5 pb-8 sm:gap-3 sm:px-5 sm:pb-14">
        {/* Your idea */}
        {f.user && (
          <div className={`flex animate-bubblein items-end gap-1 transition-all duration-700 sm:gap-2 ${f.key > 0 ? "scale-90 opacity-70" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={buddySprite("nox", "dreamy")} alt="You, calm" className={`object-contain transition-all duration-700 ${f.key > 0 ? "h-8 sm:h-14" : "h-12 sm:h-24"}`} />
            <p className="max-w-[15rem] rounded-2xl rounded-bl-md bg-paper px-1.5 py-1 text-left text-[8px] leading-snug text-ink shadow-lift sm:rounded-3xl sm:px-4 sm:py-2.5 sm:text-[14px]">
              <Streamed text={IDEA} words={f.userWords} />
            </p>
          </div>
        )}
        {f.opener && f.key === 0 && <p className="animate-fadein font-display text-xs font-semibold text-paper drop-shadow sm:text-2xl">{RIGHT.opener}</p>}

        {/* The key perspectives, one after another */}
        {f.key > 0 && (
          <div className={`flex flex-wrap items-start justify-center gap-0.5 transition-all duration-700 sm:gap-1.5 ${converged ? "scale-90 opacity-40" : ""}`}>
            {RIGHT.key.slice(0, f.key).map((k, i) => (
              <span key={k.id} className="flex items-start gap-0.5 sm:gap-1.5">
                {i > 0 && <span aria-hidden className="mt-3 text-[9px] text-amber sm:mt-6 sm:text-base">→</span>}
                <span className="flex animate-pop flex-col items-center">
                  <Avatar id={k.id} size="sm" />
                  <span className="mt-0.5 rounded-full bg-amber px-1 text-[7px] font-extrabold uppercase tracking-wide text-ink sm:px-2 sm:text-[11px]">{k.role}</span>
                </span>
              </span>
            ))}
          </div>
        )}

        {/* …and everyone else, fast */}
        {f.more > 0 && (
          <div className={`flex max-w-[95%] flex-wrap justify-center -space-x-1 transition-all duration-700 sm:-space-x-2 ${converged ? "scale-75 opacity-30" : ""}`}>
            {RIGHT.more.slice(0, f.more).map((id) => (
              <span key={id} className="animate-pop">
                <Avatar id={id} size="xs" />
              </span>
            ))}
          </div>
        )}
        {f.manyMore && !converged && <p className="animate-pop font-display text-xs font-semibold text-amber drop-shadow sm:text-2xl">{RIGHT.manyMore}</p>}

        {/* Many perspectives → one evolving understanding */}
        {converged && (
          <div className="w-full max-w-md animate-risein rounded-2xl border border-teal/40 bg-[#14232a]/85 px-2 py-1.5 text-center shadow-[0_0_40px_6px_rgba(63,167,163,0.25)] backdrop-blur sm:rounded-3xl sm:px-5 sm:py-3">
            <p className="font-display text-xs font-semibold text-paper sm:text-2xl">{RIGHT.understanding}</p>
            <p className="mt-1 flex flex-wrap justify-center gap-0.5 sm:mt-2 sm:gap-1">
              {RIGHT.model.map((m, i) => (
                <span
                  key={m}
                  className={`rounded-full px-1 py-px text-[7px] font-semibold transition-all duration-300 sm:px-2.5 sm:py-0.5 sm:text-xs ${i < f.model ? "bg-teal text-ink" : "bg-white/10 text-paper/35"}`}
                >
                  {m}
                </span>
              ))}
            </p>
          </div>
        )}

        {/* The loop that is the product */}
        {f.loop > 0 && (
          <p className="flex max-w-md flex-wrap justify-center gap-x-1 gap-y-0.5 text-[7.5px] text-paper/85 sm:text-sm">
            {RIGHT.loop.slice(0, f.loop).map((s, i) => (
              <span key={i} className="animate-fadein">
                {i > 0 && <span className="mr-1 text-amber/70">→</span>}
                {s}
              </span>
            ))}
            {f.loop >= RIGHT.loop.length && <span className="animate-fadein text-amber">↺</span>}
          </p>
        )}
      </div>

      {f.end && (
        <div className="absolute inset-x-[6%] bottom-[1.5%] z-40 animate-pop rounded-2xl border-2 border-white/40 bg-indigo px-2 py-1 text-center font-display text-[10px] font-semibold leading-tight text-paper shadow-[0_0_30px_8px_rgba(98,87,217,0.45)] sm:inset-x-[14%] sm:rounded-3xl sm:py-2 sm:text-lg">
          {RIGHT.end}
        </div>
      )}
      <div aria-hidden className={`pointer-events-none absolute inset-0 z-[35] bg-[#0b1018] transition-opacity duration-1000 ${f.dim ? "opacity-40" : "opacity-0"}`} />
    </section>
  );
}

/** While the general AI plays: the investigation is waiting its turn. */
function UpNext() {
  return (
    <div className="absolute inset-0 z-[5] grid place-items-center bg-[#1b1320]/55 px-3 backdrop-blur-[2px]">
      <div className="max-w-sm rounded-2xl border border-white/20 bg-[#2b2130]/80 p-3 text-center shadow-lift sm:rounded-3xl sm:p-5">
        <p className="font-display text-xs font-semibold text-paper sm:text-xl">Same idea. A different approach.</p>
        <p className="mt-0.5 text-[9px] text-paper/70 sm:text-sm">Up next, once the chats on the left are done…</p>
        <div className="mt-2 flex flex-wrap justify-center gap-0.5 opacity-60 grayscale sm:mt-3 sm:gap-1">
          {RIGHT.key.map((k) => (
            <Avatar key={k.id} id={k.id} size="xs" />
          ))}
        </div>
      </div>
    </div>
  );
}

// ——— Bits ——————————————————————————————————————————————————————————————

function Title({ icon, title, subtitle, tone }: { icon: string; title: string; subtitle: string; tone: "cold" | "warm" }) {
  return (
    <div className="relative z-10 mx-auto flex flex-col items-center px-1.5 pt-2 text-center sm:pt-4">
      <p className={`inline-flex items-center gap-1.5 rounded-xl border px-2 py-1 font-display text-[11px] font-semibold shadow-lift backdrop-blur sm:gap-3 sm:rounded-2xl sm:px-4 sm:py-2 sm:text-2xl ${tone === "cold" ? "border-white/25 bg-[#1f2937]/80 text-paper" : "border-amber/40 bg-[#2b2130]/75 text-paper"}`}>
        <span aria-hidden className="grid h-5 w-5 place-items-center rounded-lg bg-white/10 text-xs sm:h-9 sm:w-9 sm:text-lg">
          {icon}
        </span>
        {title}
      </p>
      {subtitle && <p className="mt-1 animate-fadein text-[9px] font-medium leading-tight text-paper drop-shadow sm:text-base">{subtitle}</p>}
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
  sm: "h-8 w-8 sm:h-14 sm:w-14 lg:h-16 lg:w-16",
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
