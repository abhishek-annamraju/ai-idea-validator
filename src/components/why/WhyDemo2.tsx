"use client";

import Link from "next/link";
import { buddySprite } from "@/lib/buddies";
import { LeftSide, RightSide, SPEEDS, Title, clock, useClock } from "@/components/why/WhyDemo";
import { ILLUSTRATIVE } from "@/lib/whyDemo";
import {
  DURATION2,
  JOURNEYS,
  SCRIBBLE,
  SLOW_COOKED,
  T2,
  TEAM_TOPICS,
  TITLE,
  TOOLS,
  frame2,
  widths,
  type Frame2,
  type Journey,
  type ToolsFrame,
} from "@/lib/whyDemo2";

const [CHAT, TOOL, INV] = JOURNEYS;

/**
 * "Why this investigator? 2": the same idea, three journeys. The regular AI
 * chat (the first story's left side), an existing validation tool, then the
 * investigation in the big window. Ends on all three, side by side.
 */
export function WhyDemo2() {
  const { t, playing, setPlaying, speed, setSpeed, seek } = useClock(DURATION2);
  const f = frame2(t);
  const ended = t >= DURATION2;
  const [a, b, c] = widths(f.phase);

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#10161f] text-paper">
      {/* Controls */}
      <div className="z-40 shrink-0 border-b border-white/10 bg-[#10161f]/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-2 px-3 py-2 sm:px-5">
          <Link href="/" aria-label="Home" className="rounded-full px-2 py-1.5 text-sm text-paper/75 hover:bg-white/10 hover:text-paper sm:px-3">
            ←<span className="hidden sm:inline"> Home</span>
          </Link>
          <p className="mr-auto min-w-0 truncate font-display text-sm font-semibold sm:text-lg">
            {TITLE} <span className="hidden font-sans text-[11px] font-normal text-paper/45 lg:inline">· {ILLUSTRATIVE}</span>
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
            <span className="hidden sm:inline"> {playing ? "Pause" : ended ? "Play again" : "Play"}</span>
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
            aria-label="Replay"
            className="rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
          >
            ↺<span className="hidden sm:inline"> Replay</span>
          </button>
          <button
            onClick={() => {
              seek(DURATION2);
              setPlaying(false);
            }}
            className="hidden rounded-full bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 sm:inline-flex"
          >
            Skip to the end
          </button>
        </div>
        {/* The timeline: drag to any moment; marks where each journey starts */}
        <div className="mx-auto flex max-w-[1500px] items-center gap-2 px-3 pb-1.5 sm:gap-3 sm:px-5">
          <span className="w-9 shrink-0 text-right font-mono text-[10px] tabular-nums text-paper/55 sm:text-xs">{clock(t)}</span>
          <div className="relative h-4 flex-1">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/15">
              <div className="h-full rounded-full bg-gradient-to-r from-coral via-amber to-teal" style={{ width: `${(t / DURATION2) * 100}%` }} />
            </div>
            {[T2.tools.start, T2.inv.start, T2.final].map((x) => (
              <span key={x} aria-hidden className="pointer-events-none absolute top-1/2 h-2.5 w-0.5 -translate-y-1/2 rounded bg-paper/50" style={{ left: `${(x / DURATION2) * 100}%` }} />
            ))}
            <input
              type="range"
              min={0}
              max={DURATION2}
              step={0.1}
              value={t}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Move to a point in the demo"
              aria-valuetext={`${clock(t)} of ${clock(DURATION2)}`}
              className="why-scrub absolute inset-0 h-4 w-full cursor-pointer appearance-none bg-transparent"
            />
          </div>
          <span className="w-9 shrink-0 font-mono text-[10px] tabular-nums text-paper/40 sm:text-xs">{clock(DURATION2)}</span>
        </div>
      </div>

      {/* Three windows: the one playing gets the room; the investigation, the most */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1500px] flex-1 px-1.5 py-1.5 sm:px-4 sm:py-3">
        <div
          className="relative grid h-full w-full gap-1 overflow-hidden rounded-2xl transition-[grid-template-columns] duration-700 ease-out sm:gap-2 sm:rounded-3xl"
          style={{ gridTemplateColumns: `${a}fr ${b}fr ${c}fr` }}
        >
          <Window active={f.phase === "chat"}>
            {f.phase === "chat" ? (
              <LeftSide f={f.chat} end={[`${CHAT.end.emoji} A bland instant noodles in 2 minutes,`, "or an overcooked steak after hours."]} />
            ) : (
              <Shrunk j={CHAT} scene="/scenes/living-room.webp" tone="coral" narrow={f.phase !== "tools"} />
            )}
          </Window>
          <Window active={f.phase === "tools"}>
            {f.phase === "chat" ? <UpNext j={TOOL} /> : f.phase === "tools" ? <ToolsSide f={f.tools} /> : <Shrunk j={TOOL} scene="/scenes/study-blur.webp" tone="amber" narrow />}
          </Window>
          <Window active={f.phase === "investigator"}>
            {f.invOpen ? (
              <RightSide
                f={f.investigator}
                afterOpener={
                  f.slowCooked && (
                    <div className="mt-1 max-w-lg animate-fadein rounded-2xl bg-[#1b1410]/55 px-3 py-2 backdrop-blur-sm sm:mt-2 sm:rounded-3xl sm:px-6 sm:py-4">
                      <p className="font-display text-xs font-semibold text-amber sm:text-2xl">{SLOW_COOKED[0]}</p>
                      <p className="mt-0.5 text-[10px] leading-snug text-paper/90 sm:mt-1 sm:text-lg">{SLOW_COOKED[1]}</p>
                    </div>
                  )
                }
              >
                <InvestigatorExtras f={f} />
              </RightSide>
            ) : (
              <UpNext j={INV} />
            )}
          </Window>

          {f.phase === "final" && (
            <Final
              f={f}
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

function Window({ active, children }: { active: boolean; children: React.ReactNode }) {
  return (
    <div className={`relative grid min-w-0 overflow-hidden rounded-xl shadow-lift transition-[opacity,filter] duration-700 sm:rounded-2xl [&>section]:h-full ${active ? "" : "opacity-95"}`}>
      {children}
    </div>
  );
}

/** A journey that hasn't started yet. */
function UpNext({ j }: { j: Journey }) {
  return (
    <section aria-label={j.title} className="grid h-full place-items-center bg-[#161d28] p-2 text-center">
      <div className="opacity-60">
        <p className="text-xl sm:text-3xl" aria-hidden>
          {j.icon}
        </p>
        <p className="mt-1 font-display text-[10px] font-semibold leading-tight sm:text-base">{j.title}</p>
        <p className="mt-0.5 text-[8px] uppercase tracking-widest text-paper/50 sm:text-[10px]">Up next</p>
      </div>
    </section>
  );
}

/** A journey that has played: shrunk to how it ended. */
function Shrunk({ j, scene, tone, narrow }: { j: Journey; scene: string; tone: "coral" | "amber"; narrow?: boolean }) {
  return (
    <section aria-label={j.title} className="relative grid h-full animate-fadein place-items-center overflow-hidden p-2 text-center [&>div]:max-h-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={scene} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover [filter:grayscale(0.7)_brightness(0.35)_blur(1px)]" />
      <div className="relative">
        <p className={`font-display text-[10px] font-semibold text-paper/80 sm:text-base ${narrow ? "hidden sm:block" : ""}`}>
          <span aria-hidden>{j.icon}</span> {j.title}
        </p>
        <p className="mt-1 text-3xl sm:text-5xl" aria-hidden>
          {j.end.emoji}
        </p>
        <p
          className={`${narrow ? "hidden sm:block" : ""} mx-auto mt-2 max-w-[16rem] rounded-xl border-2 border-white/30 px-2 py-1.5 font-display text-[9px] font-semibold leading-tight text-ink sm:text-base ${
            tone === "coral" ? "bg-coral text-paper shadow-[0_0_26px_6px_rgba(217,108,95,0.4)]" : "bg-amber shadow-[0_0_26px_6px_rgba(229,168,75,0.4)]"
          }`}
        >
          {j.end.line}
        </p>
        {/* What it was like: there to read from the moment it ends */}
        <Checks j={j} className="mx-auto mt-2 hidden max-w-[20rem] text-left sm:block" />
      </div>
    </section>
  );
}

/** A journey's eight, compact: ✕ for the first two, ✓ for the investigation. */
function Checks({ j, className = "" }: { j: Journey; className?: string }) {
  const good = j.key === "investigator";
  return (
    <ul className={`animate-fadein divide-y divide-white/10 rounded-xl bg-[#10161f]/75 px-2 py-1 backdrop-blur ${className}`}>
      {j.checks.map((c) => (
        <li key={c.text} className="flex items-center gap-1.5 py-0.5 text-[10px] leading-tight text-paper/90 lg:text-xs">
          <span aria-hidden className="w-3.5 shrink-0 text-center">
            {c.icon}
          </span>
          <span className="min-w-0 flex-1">{c.text}</span>
          <span aria-label={good ? "yes" : "no"} className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full text-[8px] font-bold text-white ${good ? "bg-moss" : "bg-coral"}`}>
            {good ? "✓" : "✕"}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ——— The validation tool —————————————————————————————————————————————————

/** Where its yellow notes land: over the reports, around you (never over your request or the progress card). */
const TOOL_STICKY_SPOTS = [
  { l: "4%", t: "62%", r: -6 },
  { l: "1%", t: "52%", r: 5 },
  { l: "40%", t: "52%", r: -3 },
  { l: "2%", t: "78%", r: 4 },
  { l: "66%", t: "30%", r: -5 },
  { l: "26%", t: "70%", r: 6 },
  { l: "22%", t: "30%", r: 5 },
  { l: "46%", t: "31%", r: -4 },
  { l: "72%", t: "46%", r: 3 },
  { l: "10%", t: "42%", r: -4 },
  { l: "56%", t: "40%", r: 6 },
  { l: "34%", t: "36%", r: -6 },
  { l: "54%", t: "60%", r: -3 },
  { l: "4%", t: "34%", r: 4 },
  { l: "24%", t: "56%", r: -5 },
  { l: "36%", t: "46%", r: -2 },
];

function ToolsSide({ f }: { f: ToolsFrame }) {
  const done = f.papers >= TOOLS.papers.length;
  return (
    <section aria-label={TOOL.title} className="relative overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/scenes/study-blur.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover [filter:saturate(0.6)_brightness(0.45)]" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#1b2230]/70 via-[#1b2230]/30 to-[#12161f]/80" />

      <Title icon={TOOL.icon} title={TOOL.title} subtitle={TOOL.subtitle} tone="cold" />

      {/* You ask for a validation */}
      {f.prompt && (
        <p className="absolute left-[4%] top-[20%] z-20 max-w-[46%] animate-bubblein rounded-2xl rounded-bl-md bg-paper px-2 py-1 text-[9px] text-ink shadow-lift sm:px-3 sm:py-2 sm:text-sm">
          {TOOLS.prompt}
        </p>
      )}
      {f.running && !done && (
        <div className="absolute right-[4%] top-[20%] z-20 w-[46%] animate-fadein rounded-xl bg-[#1f2937]/90 px-2 py-1.5 text-[9px] shadow-lift sm:px-3 sm:py-2 sm:text-sm">
          <p className="font-semibold">⚙️ {TOOLS.running}</p>
          <p className="text-paper/60">{TOOLS.steps[f.step]}…</p>
          <div className="mt-1 h-1 rounded-full bg-white/15">
            <div className="h-full rounded-full bg-amber transition-[width] duration-500" style={{ width: `${Math.max(8, (f.papers / TOOLS.papers.length) * 100)}%` }} />
          </div>
        </div>
      )}

      {/* The reports land, one after another */}
      {TOOLS.papers.slice(0, f.papers).map((p) => (
        <div
          key={p.key}
          className="absolute z-10 w-[28%] animate-slap rounded-md bg-[#f7f3ea] px-1.5 py-1 text-ink shadow-[0_6px_18px_rgba(0,0,0,0.35)] sm:rounded-lg sm:px-2.5 sm:py-2"
          // They land below your request and the progress card (which sit at 20%), not under them.
          style={{ left: `${p.x}%`, top: `${31 + p.y * 0.75}%`, transform: `rotate(${p.r}deg)` }}
        >
          <p className="truncate text-[8px] font-semibold sm:text-xs">{p.title}</p>
          <Paper kind={p.kind} />
        </div>
      ))}

      {/* What you go through with it */}
      {TOOLS.stickies.slice(0, f.stickies).map((s, i) => {
        const at = TOOL_STICKY_SPOTS[i % TOOL_STICKY_SPOTS.length];
        return (
          <span
            key={s}
            className="absolute z-30 w-[26%] animate-slap bg-[#F7DD84] px-1 py-0.5 text-center font-display text-[7px] font-bold uppercase italic leading-tight text-ink shadow-lift sm:w-[18%] sm:px-2 sm:py-1.5 sm:text-xs"
            style={{ left: at.l, top: at.t, ["--r" as string]: `${at.r}deg`, transform: `rotate(${at.r}deg)` }}
          >
            {s}
          </span>
        );
      })}
      {/* …and the question marks, around you */}
      <div aria-hidden className="pointer-events-none absolute bottom-[30%] left-1/2 z-[16] h-[16%] w-[34%] -translate-x-1/2">
        {Array.from({ length: f.scribbles }).map((_, i) => (
          <span key={i} className="absolute animate-pop font-display text-lg font-bold text-paper/70 sm:text-3xl" style={{ left: `${(i * 29) % 90}%`, top: `${(i * 37) % 70}%`, transform: `rotate(${((i * 23) % 40) - 20}deg)` }}>
            ?
          </span>
        ))}
      </div>

      {/* Stacks of paper, growing */}
      <div aria-hidden className="absolute bottom-[3%] left-[3%] z-10 flex items-end gap-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col-reverse">
            {Array.from({ length: Math.min(8, f.papers + i) }, (_, k) => (
              <span key={k} className="-mt-px block h-1.5 w-8 rounded-sm border border-black/10 bg-[#ece6d8] sm:h-2 sm:w-14" style={{ transform: `translateX(${(k % 3) - 1}px)` }} />
            ))}
          </div>
        ))}
      </div>

      {/* You, reading it all */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={buddySprite("nox", f.face)} alt="You, reading report after report" className="absolute bottom-0 left-1/2 z-[15] h-[34%] -translate-x-1/2 object-contain" />

      {/* …and a score */}
      {f.score > 0 && (
        <div className="absolute bottom-[24%] right-[3%] z-20 w-[26%] animate-pop rounded-xl bg-[#f7f3ea] px-2 py-1 text-center text-ink shadow-lift sm:px-3 sm:py-2">
          <p className="text-[8px] font-semibold sm:text-xs">{TOOLS.scoreLabel}</p>
          <Gauge value={f.score} />
        </div>
      )}

      <div aria-hidden className={`pointer-events-none absolute inset-0 z-[35] bg-[#0b1018] transition-opacity duration-1000 ${f.dim ? "opacity-50" : "opacity-0"}`} />

      {f.end && (
        <div className="absolute inset-x-[6%] bottom-[2%] z-40 animate-pop rounded-2xl border-2 border-white/40 bg-amber px-2 py-1.5 text-center font-display text-xs font-semibold leading-tight text-ink shadow-[0_0_30px_8px_rgba(229,168,75,0.45)] sm:inset-x-[14%] sm:rounded-3xl sm:py-3 sm:text-xl">
          {TOOL.end.emoji} {TOOL.end.line}
        </div>
      )}
    </section>
  );
}

function Paper({ kind }: { kind: (typeof TOOLS.papers)[number]["kind"] }) {
  if (kind === "bars")
    return (
      <span className="mt-1 flex h-6 items-end gap-0.5 sm:h-10">
        {[40, 65, 50, 85, 70].map((h, i) => (
          <span key={i} className={`w-full rounded-t-sm ${i % 2 ? "bg-indigo/70" : "bg-teal/70"}`} style={{ height: `${h}%` }} />
        ))}
      </span>
    );
  if (kind === "logos")
    return (
      <span className="mt-1 grid grid-cols-3 gap-0.5 sm:gap-1">
        {["bg-ink", "bg-amber", "bg-navy/60", "bg-moss", "bg-coral", "bg-indigo"].map((b) => (
          <span key={b} className={`mx-auto h-2.5 w-2.5 rounded-full sm:h-4 sm:w-4 ${b}`} />
        ))}
      </span>
    );
  if (kind === "line")
    return (
      <svg viewBox="0 0 60 24" className="mt-1 h-6 w-full sm:h-10" aria-hidden>
        <polyline points="0,20 10,16 20,18 30,10 40,12 50,5 60,7" fill="none" stroke="#D96C5F" strokeWidth="2" />
        <polyline points="0,22 60,22" stroke="#243447" strokeOpacity="0.2" />
      </svg>
    );
  if (kind === "faces")
    return (
      <span className="mt-1 flex justify-center gap-0.5">
        {["mira", "asha", "rohan"].map((id) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={id} src={buddySprite(id, undefined)} alt="" className="h-4 w-4 rounded-full object-cover object-top sm:h-7 sm:w-7" />
        ))}
      </span>
    );
  if (kind === "grid")
    return (
      <span className="mt-1 grid grid-cols-2 gap-0.5">
        {["bg-moss/60", "bg-coral/60", "bg-amber/60", "bg-indigo/50"].map((b) => (
          <span key={b} className={`h-2.5 rounded-sm sm:h-4 ${b}`} />
        ))}
      </span>
    );
  return (
    <span className="mt-1 flex flex-col gap-0.5">
      {[90, 100, 70, 95, 60].map((w, i) => (
        <span key={i} className="h-0.5 rounded-full bg-navy/25 sm:h-1" style={{ width: `${w}%` }} />
      ))}
    </span>
  );
}

function Gauge({ value }: { value: number }) {
  // A half circle, filled to value/100.
  const r = 18;
  const len = Math.PI * r;
  return (
    <svg viewBox="0 0 44 26" className="mx-auto h-8 w-full sm:h-12" aria-label={`${value} out of 100`}>
      <path d={`M4,24 A${r},${r} 0 0 1 40,24`} fill="none" stroke="#E7E3DB" strokeWidth="5" strokeLinecap="round" />
      <path d={`M4,24 A${r},${r} 0 0 1 40,24`} fill="none" stroke="#D96C5F" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(value / 100) * len} ${len}`} />
      <text x="22" y="23" textAnchor="middle" fontSize="9" fontWeight="700" fill="#17202A">
        {value}
        <tspan fontSize="4.5" fill="#243447">/100</tspan>
      </text>
    </svg>
  );
}

// ——— The investigation's extra detail ————————————————————————————————————

function InvestigatorExtras({ f }: { f: Frame2 }) {
  return (
    <>
      {/* At the research team's desk: what they're digging into */}
      {f.team && (
        <div aria-label="What the research team investigates" className="pointer-events-none absolute inset-x-1 top-[26%] z-20 flex justify-between gap-1 sm:inset-x-3">
          {[TEAM_TOPICS.slice(0, 2), TEAM_TOPICS.slice(2)].map((col, side) => (
            <div key={side} className={`flex flex-col gap-1 sm:gap-2 ${side ? "items-end" : "items-start"}`}>
              {col.map((x, i) => (
                <span
                  key={x.text}
                  className="animate-slap rounded-md bg-[#f7f3ea]/95 px-1.5 py-0.5 text-[8px] font-semibold text-ink shadow-lift sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-sm"
                  style={{ animationDelay: `${(side * 2 + i) * 0.25}s`, transform: `rotate(${side ? 3 - i * 2 : -3 + i * 2}deg)` }}
                >
                  {x.icon} {x.text}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      {f.invEnd && (
        <div className="absolute inset-x-[5%] top-[24%] z-40 flex flex-col items-center gap-2 sm:inset-x-[14%] sm:gap-3">
          <p className="w-full animate-pop rounded-2xl border-2 border-white/40 bg-moss px-2 py-1.5 text-center font-display text-xs font-semibold leading-tight text-paper shadow-[0_0_34px_10px_rgba(100,140,114,0.5)] sm:rounded-3xl sm:py-3 sm:text-2xl">
            {INV.end.emoji} {INV.end.line}
          </p>
          <Checks j={INV} className="w-full max-w-md" />
        </div>
      )}
    </>
  );
}

// ——— The last screen: all three, side by side ————————————————————————————

function Final({ f, onReplay }: { f: Frame2; onReplay: () => void }) {
  return (
    <section aria-label="Three journeys" className="absolute inset-0 z-50 flex animate-fadein flex-col bg-[#10161f]/85 p-1.5 backdrop-blur-sm sm:p-3">
      <div className="scroll-slim flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="relative text-center">
          <h2 className="font-display text-base font-semibold sm:text-3xl">{TITLE}</h2>
          <p className="absolute right-2 top-0 hidden -rotate-3 text-right font-display text-xs italic leading-tight text-paper/60 xl:block">
            {SCRIBBLE.map((l) => (
              <span key={l} className="block">
                {l}
              </span>
            ))}
          </p>
        </div>
        {/* One row each for title, subtitle, ending and list, shared by all three, so the lists start level. */}
        <div className="mt-2 grid flex-1 gap-2 sm:mt-3 sm:grid-cols-[1fr_1fr_1.25fr] sm:grid-rows-[auto_auto_auto_1fr] sm:gap-x-3 sm:gap-y-0">
          {JOURNEYS.map((j) => {
            const good = j.key === "investigator";
            return (
              <article
                key={j.key}
                className={`flex flex-col rounded-xl border p-2 sm:row-span-4 sm:grid sm:grid-rows-subgrid sm:rounded-2xl sm:p-3 ${good ? "border-indigo/50 bg-[#1d2140]/90 shadow-[0_0_30px_6px_rgba(98,87,217,0.35)]" : "border-white/10 bg-[#161d28]/90"}`}
              >
                <p className="font-display text-sm font-semibold sm:text-xl">
                  <span aria-hidden>{j.icon}</span> {j.title}
                </p>
                <p className="text-[10px] text-paper/60 sm:text-sm">{j.subtitle}</p>
                <p
                  className={`mt-1.5 rounded-lg px-2 py-1 text-[10px] font-semibold leading-snug sm:mt-2 sm:flex sm:items-center sm:text-sm ${
                    good ? "bg-moss/90 text-paper" : j.key === "chat" ? "bg-coral/90 text-paper" : "bg-amber/90 text-ink"
                  }`}
                >
                  <span>
                    {j.end.emoji}{" "}
                    {j.end.split ? (
                      <>
                        {j.end.line.slice(0, j.end.split)} <span className="sm:block">{j.end.line.slice(j.end.split).trim()}</span>
                      </>
                    ) : (
                      j.end.line
                    )}
                  </span>
                </p>
                <ul className="mt-1.5 divide-y divide-white/10 sm:mt-2">
                  {j.checks.map((c, i) => (
                    <li key={c.text} className="flex items-center gap-2 py-0.5 text-[10px] sm:py-1 sm:text-sm">
                      <span aria-hidden className="w-4 shrink-0 text-center text-[10px] sm:text-sm">
                        {c.icon}
                      </span>
                      <span className="min-w-0 flex-1 text-paper/90">{c.text}</span>
                      <span
                        aria-label={good ? "yes" : "no"}
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-bold text-white sm:h-5 sm:w-5 sm:text-[11px] ${good ? "bg-moss" : "bg-coral"}`}
                      >
                        {good ? "✓" : "✕"}
                      </span>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
        {f.cta && (
          <div className="mt-2 flex animate-fadein flex-wrap items-center justify-center gap-2 sm:mt-3 sm:gap-3">
            <Link href="/new" className="btn-primary !px-3 !py-2 text-xs sm:!px-5 sm:!py-2.5 sm:text-sm">
              Start investigating your idea →
            </Link>
            <button onClick={onReplay} className="btn border border-white/20 !px-3 !py-2 text-xs text-paper hover:bg-white/10 sm:!px-5 sm:!py-2.5 sm:text-sm">
              ↺ Watch again
            </button>
            <span className="w-full text-center text-[9px] text-paper/40 sm:text-[11px]">{ILLUSTRATIVE}</span>
          </div>
        )}
      </div>
    </section>
  );
}
