"use client";

import { useEffect, useState } from "react";
import type { NexEmotion } from "@/lib/nex";

/**
 * Nex — the product's mascot and navigator. A cute starry-eared creature (not a
 * generic "investigator"). Rendered from hand-cut sprite emotions. Idle float +
 * breathe honour prefers-reduced-motion via CSS. Nex is also the loader.
 */

export type CompanionState = "idle" | "listening" | "thinking" | "speaking";
export type { NexEmotion };

const STATE_TO_EMOTION: Record<CompanionState, NexEmotion> = {
  idle: "idle",
  listening: "listen",
  thinking: "think",
  speaking: "talk",
};

export function Nex({
  emotion,
  state = "idle",
  size = 96,
  float = true,
}: {
  emotion?: NexEmotion;
  state?: CompanionState;
  size?: number;
  float?: boolean;
}) {
  const emo = emotion ?? STATE_TO_EMOTION[state];
  const listening = state === "listening";
  return (
    <div
      className="relative shrink-0 select-none"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Nex the companion (${emo})`}
    >
      {listening && (
        <>
          <span className="absolute inset-0 rounded-full animate-pulsering" style={{ border: "2px solid #6257D9" }} />
          <span className="absolute inset-0 rounded-full animate-pulsering" style={{ border: "2px solid #6257D9", animationDelay: "1s" }} />
        </>
      )}
      <div className={float ? "h-full w-full animate-floaty" : "h-full w-full"}>
        <div className={float ? "h-full w-full animate-breathe" : "h-full w-full"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/nex/${emo}.webp`}
            alt=""
            width={size}
            height={size}
            draggable={false}
            className="h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(36,52,71,0.18)]"
          />
        </div>
      </div>
    </div>
  );
}

/** Back-compat alias — existing code imports `Companion`. */
export const Companion = Nex;

export function CompanionMark({ size = 30 }: { size?: number }) {
  return <Nex size={size} state="idle" />;
}

/** Rotating line Nex "says" while listening/among idle states. */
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

const LOADING_POSES: NexEmotion[] = ["think", "search", "nerd"];

/** A small inline Nex loader with a rotating status line. Used wherever we wait. */
export function NexLoader({
  size = 44,
  emotion,
  lines = ["Nex is thinking…"],
}: {
  size?: number;
  emotion?: NexEmotion;
  lines?: string[];
}) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (lines.length <= 1) return;
    const t = setInterval(() => setI((v) => (v + 1) % lines.length), 1600);
    return () => clearInterval(t);
  }, [lines.length]);
  return (
    <div className="flex items-center gap-3">
      <Nex size={size} emotion={emotion ?? LOADING_POSES[i % LOADING_POSES.length]} />
      <span key={i} className="animate-risein text-sm text-navy/70">
        {lines[i]}
      </span>
    </div>
  );
}
