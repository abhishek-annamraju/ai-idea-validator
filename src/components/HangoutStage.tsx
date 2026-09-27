"use client";

import { AttachmentChips } from "@/components/Attach";
import type { Attachment } from "@/lib/docs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Nex } from "@/components/Companion";
import { Inline, prefersReducedMotion, parseInline } from "@/components/ChatBits";
import { useCastLookup } from "@/components/CastNames";
import { buddySprite, faceNames } from "@/lib/buddies";
import { nexNotePose } from "@/lib/nex";
import { speakDuration, stageState, type CastOnStage } from "@/lib/hangout";
import { token } from "@/lib/palette";
import type { ChatMessage } from "@/lib/types";

/**
 * The people you're with, in the room with you: Kai and Maya on your sofa, or
 * Remy across the café table. No chat log, no "typing…": they're big, they talk
 * in speech bubbles, their faces change with what they say, and whoever isn't
 * talking reacts to whoever is.
 */
export function HangoutStage({
  castIds,
  visible,
  awaiting,
  userTyping,
  place = "your living room",
}: {
  castIds: string[];
  visible: ChatMessage[];
  awaiting: boolean;
  userTyping: boolean;
  /** Where you are, for screen readers. */
  place?: string;
}) {
  const solo = castIds.length === 1;
  const trio = castIds.length >= 3;
  const quad = castIds.length >= 4;
  const stage = stageState(castIds, visible, { awaiting, userTyping });
  // Everything said since you last spoke, in order (the phone strip scrolls through it).
  const latestLines = stage.cast.flatMap((c) => c.lines).sort((a, b) => visible.indexOf(a) - visible.indexOf(b));
  const newest = latestLines[latestLines.length - 1];
  const cast = useCastLookup();
  const names = castIds.map((id) => cast(id)?.name ?? id).join(" and ");

  // Warm the cache with every face so expression changes never flash.
  useEffect(() => {
    for (const id of castIds) for (const e of faceNames(id)) new Image().src = buddySprite(id, e);
  }, [castIds]);

  return (
    <section aria-label={`${names}, with you at ${place}`} className="relative">
      {/* Nex, off to the side with a notebook */}
      <div className="absolute right-0 top-0 z-20 flex items-center gap-1.5 rounded-full bg-paper/85 py-1 pl-1 pr-3 text-xs text-navy/70 shadow-card backdrop-blur">
        <Nex size={34} emotion={nexNotePose(newest?.emotion, newest?.id ?? visible[visible.length - 1]?.id ?? "", awaiting)} float={false} />
        <span>
          Nex is taking notes <span aria-hidden>📝</span>
        </span>
      </div>

      {/* Screen readers hear each line as it's said. */}
      <p className="sr-only" aria-live="polite">
        {awaiting
          ? `${names} ${solo ? "is" : "are"} thinking it over.`
          : newest
            ? `${cast(newest.speaker)?.name ?? "Someone"}: ${newest.content}`
            : ""}
      </p>

      {/* Phones: one bubble strip above both of them, tail pointing at whoever spoke; it scrolls, so nothing said is lost */}
      <BubbleScroll count={latestLines.length} className="mt-12 max-h-[42vh] sm:hidden">
        {stage.lastUser && (
          <div className="flex justify-end">
            <YouBubble text={stage.lastUser.content} dim={latestLines.length > 0} attachments={stage.lastUser.attachments} />
          </div>
        )}
        {latestLines.map((m) => (
          <SpeechBubble
            key={m.id}
            message={m}
            active={m === newest}
            tail={
              solo
                ? "center"
                : castIds.indexOf(m.speaker ?? "") === 0
                  ? "left"
                  : castIds.indexOf(m.speaker ?? "") === castIds.length - 1
                    ? "right"
                    : "center"
            }
            compact
            earlier={m !== newest}
          />
        ))}
      </BubbleScroll>

      {/* With three of them, what you said sits above them (there's no gap between them to put it in). */}
      {trio && stage.lastUser && (
        <div className="hidden justify-end pt-12 sm:flex">
          <div className="w-[34%]">
            <YouBubble text={stage.lastUser.content} dim={latestLines.length > 0} attachments={stage.lastUser.attachments} />
          </div>
        </div>
      )}

      <div
        className={`relative grid items-end gap-2 sm:pt-12 ${solo ? "grid-cols-1 sm:gap-10" : quad ? "grid-cols-4 gap-1 sm:gap-3" : trio ? "grid-cols-3 sm:gap-5" : "grid-cols-2 sm:gap-10"} ${
          trio && stage.lastUser ? "sm:!pt-3" : ""
        }`}
      >
        {stage.cast.map((c) => (
          <div key={c.id} className="flex min-w-0 flex-col items-center justify-end">
            {/* Wider screens: a bubble over each head; earlier ones stay, and the column scrolls */}
            <BubbleScroll
              count={c.lines.length}
              className={`mb-3 hidden w-full max-h-[min(44vh,420px)] sm:block ${solo ? "max-w-[620px]" : quad ? "max-w-[270px]" : trio ? "max-w-[320px]" : "max-w-[400px]"}`}
              center
            >
              {c.lines.map((m, i) => (
                <SpeechBubble
                  key={m.id}
                  message={m}
                  active={m === newest}
                  earlier={i < c.lines.length - 1}
                  tail="down"
                />
              ))}
            </BubbleScroll>
            <Figure member={c} large={solo} small={trio} tiny={quad} />
          </div>
        ))}
      </div>

      {stage.note && (
        <p className="mx-auto mt-4 w-fit max-w-[92%] animate-risein whitespace-pre-wrap rounded-xl border border-teal/30 bg-teal-soft/90 px-4 py-2 text-sm text-ink/85 backdrop-blur">
          {stage.note.content}
        </p>
      )}

      {/* What you said — they're answering you, so it stays in view (between them, or beside them, on wider screens) */}
      {stage.lastUser && !trio && (
        <div
          className={`pointer-events-none absolute hidden justify-center sm:flex ${
            solo ? "bottom-24 right-0 w-[30%]" : "bottom-16 left-1/2 w-[30%] -translate-x-1/2"
          }`}
        >
          <YouBubble text={stage.lastUser.content} dim={latestLines.length > 0} attachments={stage.lastUser.attachments} />
        </div>
      )}
    </section>
  );
}

export function YouBubble({ text, dim, attachments }: { text: string; dim: boolean; attachments?: Attachment[] }) {
  return (
    <div
      className={`relative max-w-[85%] animate-pop whitespace-pre-wrap rounded-2xl bg-indigo px-4 py-2.5 text-paper shadow-lift transition-opacity sm:max-w-full ${
        dim ? "opacity-85" : ""
      }`}
    >
      <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-paper/70">You</span>
      <span className="line-clamp-4">{text}</span>
      <AttachmentChips attachments={attachments} dark />
    </div>
  );
}

function Figure({ member, large = false, small = false, tiny = false }: { member: CastOnStage; large?: boolean; small?: boolean; tiny?: boolean }) {
  const c = useCastLookup()(member.id);
  const t = token(c?.token ?? "stone");
  return (
    <figure className="relative flex flex-col items-center">
      <div
        className={`relative transition-transform duration-300 ease-out ${
          member.speaking ? "-translate-y-1 scale-[1.05]" : "scale-100"
        }`}
      >
        {/* A new face remounts the image, so every expression change pops. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={member.face}
          src={buddySprite(member.id, member.face)}
          alt={`${c?.name ?? "Buddy"} looking ${member.face}`}
          draggable={false}
          className={`relative z-10 w-auto max-w-full animate-pop object-contain drop-shadow-[0_10px_18px_rgba(23,32,42,0.25)] ${
            large
              ? "h-[200px] sm:h-[clamp(180px,32vh,320px)]"
              : tiny
                ? "h-[84px] sm:h-[clamp(120px,20vh,200px)]"
                : small
                ? "h-[112px] sm:h-[clamp(130px,22vh,220px)]"
                : "h-[150px] sm:h-[clamp(140px,24vh,240px)]"
          }`}
        />
        {member.thinking && <ThoughtCloud />}
      </div>
      <div aria-hidden className="-mt-3 h-4 w-3/4 rounded-[50%] bg-ink/25 blur-md" />
      <figcaption
        className={`mt-1 max-w-full rounded-full bg-paper/90 text-center leading-tight shadow-card backdrop-blur ${tiny ? "px-2 py-0.5 sm:px-3 sm:py-1" : "px-3 py-1"}`}
        style={{ boxShadow: member.speaking ? `0 0 0 2px ${t.base}` : undefined }}
      >
        <span className="text-sm font-semibold" style={{ color: t.ink }}>
          {c?.name} <span aria-hidden>{c?.emoji}</span>
        </span>
        <span className={`block text-[11px] text-navy/60 ${tiny ? "hidden sm:block" : ""}`}>
          {c?.occupation}
          <span className={small ? "hidden lg:inline" : ""}> · {c?.role}</span>
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * They're mulling it over, shown as a thought, not a typing indicator. It
 * breathes: the little bubbles puff up one after another, the cloud bobs, and
 * the dots bounce, so it reads as "thinking" at a glance.
 */
export function ThoughtCloud() {
  return (
    <div aria-hidden className="absolute -right-3 -top-6 z-20 animate-pop sm:-right-12 sm:-top-2">
      <div className="relative animate-bob">
        <div className="flex items-center gap-1.5 rounded-[1.4rem] border border-stone/60 bg-paper px-3.5 py-2 shadow-lift">
          <span className="inline-block origin-bottom animate-wiggle text-lg">🤔</span>
          <span className="flex items-end gap-1 pb-0.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1.5 w-1.5 animate-dotbounce rounded-full bg-indigo/70" style={{ animationDelay: `${i * 0.18}s` }} />
            ))}
          </span>
        </div>
      </div>
      {/* the trail of little thought bubbles, puffing up in turn */}
      <span className="absolute -bottom-2 left-4 h-3 w-3 animate-puff rounded-full border border-stone/60 bg-paper shadow-card" style={{ animationDelay: "0.25s" }} />
      <span className="absolute -bottom-5 left-1.5 h-2 w-2 animate-puff rounded-full border border-stone/60 bg-paper shadow-card" />
    </div>
  );
}

/**
 * A column of speech bubbles that scrolls: everything said since you last
 * spoke stays readable, and the newest line is kept in view as it arrives
 * (unless you've scrolled up to reread something).
 */
function BubbleScroll({ count, className = "", center = false, children }: { count: number; className?: string; center?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && pinned.current) el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [count]);
  return (
    <div
      ref={ref}
      aria-hidden
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
      className={`scroll-slim overflow-y-auto overscroll-contain ${className}`}
    >
      <div className={`flex min-h-full flex-col justify-end gap-2 pb-3 ${center ? "items-center" : ""}`}>{children}</div>
    </div>
  );
}

export function SpeechBubble({
  message,
  active,
  faded = false,
  earlier = false,
  tail,
  compact = false,
}: {
  message: ChatMessage;
  active: boolean;
  /** Quieter, clamped to two lines (hover to read): for side views. */
  faded?: boolean;
  /** Said earlier in this exchange: quieter, but whole. */
  earlier?: boolean;
  tail: "down" | "left" | "right" | "center";
  compact?: boolean;
}) {
  const c = useCastLookup()(message.speaker);
  const t = token(c?.token ?? "stone");
  const tailPos =
    tail === "down" || tail === "center" ? "left-1/2 -translate-x-1/2" : tail === "left" ? "left-8" : "right-8";
  return (
    <div
      className={`relative w-fit max-w-full origin-bottom animate-bubblein rounded-3xl border-2 bg-paper px-4 py-2.5 text-ink shadow-lift transition-all duration-700 ease-out ${
        tail === "right" ? "self-end" : tail === "left" ? "self-start" : tail === "center" ? "self-center" : ""
      } ${
        faded
          ? "group/bubble z-10 cursor-default text-sm opacity-60 hover:scale-[1.02] hover:opacity-100 hover:shadow-lift"
          : earlier
            ? "text-[15px] opacity-75 hover:opacity-100"
            : active
            ? "opacity-100"
            : "opacity-80 hover:opacity-100"
      } ${
        compact ? "text-[15px]" : "text-base"
      }`}
      style={{ borderColor: active ? t.base : `${t.base}55` }}
    >
      {compact && (
        <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide" style={{ color: t.ink }}>
          {c?.name}
        </span>
      )}
      {faded ? (
        // hover to read the whole of what they said earlier
        <span className="line-clamp-2 group-hover/bubble:line-clamp-none">
          <Inline text={message.content} />
        </span>
      ) : earlier ? (
        <Inline text={message.content} />
      ) : (
        <SpokenText text={message.content} />
      )}
      {!faded && !earlier && (
        <span
          aria-hidden
          className={`absolute -bottom-[9px] h-4 w-4 rotate-45 border-b-2 border-r-2 bg-paper ${tailPos}`}
          style={{ borderColor: active ? t.base : `${t.base}55` }}
        />
      )}
    </div>
  );
}

/**
 * Words appear at speaking pace. The full line is laid out from the start (unsaid
 * words are just invisible) so the bubble never jumps around as it fills.
 */
export function SpokenText({ text }: { text: string }) {
  const words = useMemo(
    () =>
      parseInline(text).flatMap((s) =>
        s.text
          .split(/(\s+)/)
          .filter(Boolean)
          .map((w) => ({ w, style: s.style })),
      ),
    [text],
  );
  const [said, setSaid] = useState(() => (prefersReducedMotion() ? words.length : 0));

  useEffect(() => {
    if (said >= words.length) return;
    const step = speakDuration(text) / Math.max(1, words.length);
    const timer = setInterval(() => {
      setSaid((n) => {
        if (n + 1 >= words.length) clearInterval(timer);
        return n + 1;
      });
    }, step);
    return () => clearInterval(timer);
    // Runs once per line; `said` only moves forward from here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <span className="whitespace-pre-wrap">
      {words.map((x, i) => {
        // Spaces stay plain text so lines still wrap between words.
        if (/^\s+$/.test(x.w)) return <span key={i}>{x.w}</span>;
        // each word eases in, rather than blinking on
        const cls = `inline-block transition-[opacity,filter,transform] duration-500 ease-out ${
          i < said ? "opacity-100 blur-0 translate-y-0" : "opacity-0 blur-[3px] translate-y-[3px]"
        }`;
        if (x.style === "strong") return <strong key={i} className={cls}>{x.w}</strong>;
        if (x.style === "em") return <em key={i} className={cls}>{x.w}</em>;
        return <span key={i} className={cls}>{x.w}</span>;
      })}
    </span>
  );
}
