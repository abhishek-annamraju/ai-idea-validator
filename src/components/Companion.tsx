"use client";

import { useEffect, useState } from "react";

export type CompanionState = "idle" | "listening" | "thinking" | "speaking";

/**
 * The persistent investigator companion. An abstract, warm character — a
 * lantern-like navigator, not a chatbot bubble. It breathes when idle, ripples
 * when listening, and pulses softly when thinking. All motion is CSS-driven so
 * it honours prefers-reduced-motion automatically.
 */
export function Companion({
  state = "idle",
  size = 96,
  accent = "#6257D9",
}: {
  state?: CompanionState;
  size?: number;
  accent?: string;
}) {
  const listening = state === "listening";
  const thinking = state === "thinking";
  const speaking = state === "speaking";

  return (
    <div
      className="relative shrink-0 select-none"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Investigator companion (${state})`}
    >
      {/* Listening ripples */}
      {listening && (
        <>
          <span
            className="absolute inset-0 rounded-full animate-pulsering"
            style={{ border: `2px solid ${accent}` }}
          />
          <span
            className="absolute inset-0 rounded-full animate-pulsering"
            style={{ border: `2px solid ${accent}`, animationDelay: "1s" }}
          />
        </>
      )}

      <div className="absolute inset-0 animate-floaty">
        <div className="absolute inset-0 animate-breathe">
          <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
            <defs>
              <radialGradient id="cbody" cx="38%" cy="32%" r="75%">
                <stop offset="0%" stopColor="#FFFDF8" />
                <stop offset="42%" stopColor={accent} stopOpacity="0.92" />
                <stop offset="100%" stopColor={accent} />
              </radialGradient>
              <radialGradient id="cglow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={accent} stopOpacity="0.35" />
                <stop offset="100%" stopColor={accent} stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="50" cy="52" r="46" fill="url(#cglow)" />
            <circle
              cx="50"
              cy="50"
              r="34"
              fill="url(#cbody)"
              stroke="#FFFFFF"
              strokeOpacity="0.5"
              strokeWidth="1.2"
            />
            {/* soft inner core */}
            <circle cx="42" cy="42" r="9" fill="#FFFDF8" opacity="0.5" />
            {/* eyes */}
            <g className="origin-center animate-blink" style={{ transformBox: "fill-box" }}>
              <circle cx="42" cy="52" r="3.4" fill="#17202A" />
              <circle cx="58" cy="52" r="3.4" fill="#17202A" />
              <circle cx="43.1" cy="50.8" r="1.1" fill="#FFFDF8" />
              <circle cx="59.1" cy="50.8" r="1.1" fill="#FFFDF8" />
            </g>
            {/* mouth / expression */}
            {speaking ? (
              <ellipse cx="50" cy="62" rx="4" ry="3" fill="#17202A" opacity="0.75" />
            ) : (
              <path
                d="M44 61 Q50 65 56 61"
                fill="none"
                stroke="#17202A"
                strokeOpacity="0.7"
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}
          </svg>
        </div>
      </div>

      {/* Thinking dots */}
      {thinking && (
        <div className="absolute -right-1 -top-1 flex gap-1 rounded-full bg-paper px-2 py-1 shadow-card">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="h-1.5 w-1.5 rounded-full bg-indigo animate-breathe"
              style={{ animationDelay: `${i * 0.25}s` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** A tiny inline companion badge for headers. */
export function CompanionMark({ size = 30 }: { size?: number }) {
  return <Companion size={size} state="idle" />;
}

/** Rotating "listening" line the companion shows while a user speaks/types. */
export function CompanionSay({ lines }: { lines: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (lines.length <= 1) return;
    const t = setInterval(() => setI((v) => (v + 1) % lines.length), 3800);
    return () => clearInterval(t);
  }, [lines.length]);
  return (
    <p key={i} className="animate-risein text-navy/70">
      {lines[i]}
    </p>
  );
}
