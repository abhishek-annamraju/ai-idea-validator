"use client";

import { CAST_BY_ID, buddySprite } from "@/lib/buddies";
import { token } from "@/lib/palette";

/** Small pieces shared by the chat view and the hangout stage. */

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

type Segment = { text: string; style: "strong" | "em" | null };

/** Split chat-style *emphasis* and **bold** into styled segments. */
export function parseInline(text: string): Segment[] {
  return text
    .split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g)
    .filter(Boolean)
    .map((part) => {
      if (/^\*\*[^*\n]+\*\*$/.test(part)) return { text: part.slice(2, -2), style: "strong" as const };
      if (/^\*[^*\n]+\*$/.test(part)) return { text: part.slice(1, -1), style: "em" as const };
      return { text: part, style: null };
    });
}

/** Render chat-style formatting as real React nodes (never raw HTML). */
export function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((s, i) =>
        s.style === "strong" ? <strong key={i}>{s.text}</strong> : s.style === "em" ? <em key={i}>{s.text}</em> : <span key={i}>{s.text}</span>,
      )}
    </>
  );
}

export function BuddyFace({
  speaker,
  emotion,
  size,
  className,
}: {
  speaker: string;
  emotion?: string;
  size: number;
  /** Responsive size classes; when given they override the fixed pixel size. */
  className?: string;
}) {
  const c = CAST_BY_ID[speaker];
  return (
    <div
      className={`shrink-0 overflow-hidden rounded-full ${className ?? ""}`}
      style={{ ...(className ? {} : { width: size, height: size }), backgroundColor: token(c?.token ?? "stone").soft }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={`${speaker}-${emotion}`}
        src={buddySprite(speaker, emotion)}
        alt={`${c?.name ?? "Buddy"} looking ${emotion ?? "happy"}`}
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full animate-risein object-cover object-top"
      />
    </div>
  );
}
