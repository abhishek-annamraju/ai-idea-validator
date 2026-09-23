"use client";

import type { useVoiceInput } from "@/lib/useVoiceInput";
import { formatClock } from "@/lib/voice";

type Voice = ReturnType<typeof useVoiceInput>;

/**
 * The mic button: tap to talk, tap again when you're done. While recording it
 * shows a live level and the time; then "Writing it down…" while your speech is
 * turned into text, before anything goes on to Claude.
 */
export function VoiceButton({
  voice,
  stopLabel = "tap to stop",
  compact,
  dark,
  disabled,
}: {
  voice: Voice;
  stopLabel?: string;
  compact?: boolean;
  dark?: boolean;
  disabled?: boolean;
}) {
  if (!voice.supported) return null;
  const pad = compact ? "!py-2" : "";

  if (voice.transcribing) {
    return (
      <span
        role="status"
        className={`btn ${pad} cursor-default ${dark ? "bg-white/10 text-paper/85" : "bg-indigo-soft text-indigo-deep"}`}
      >
        <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        Writing it down…
      </span>
    );
  }

  if (voice.listening) {
    const nearlyOut = voice.engine === "openai" && voice.maxSeconds - voice.seconds <= 15;
    return (
      <button onClick={voice.stop} className={`btn-primary ${pad}`} aria-pressed title="Stop recording">
        <span aria-hidden className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-coral opacity-70" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-coral" />
        </span>
        {voice.engine === "openai" && <Level level={voice.level} />}
        <span>
          {voice.engine === "openai" ? (
            <>
              <span className={`tabular-nums ${nearlyOut ? "text-amber-soft" : ""}`}>{formatClock(voice.seconds)}</span>
              <span className="opacity-80"> · {stopLabel}</span>
            </>
          ) : (
            <>Listening… {stopLabel}</>
          )}
        </span>
      </button>
    );
  }

  return (
    <button
      onClick={voice.start}
      disabled={disabled}
      className={`${dark ? "btn !border !border-white/20 text-paper/85 hover:bg-white/10" : "btn-ghost"} ${pad}`}
      title={voice.engine === "openai" ? "Speak. Your voice is transcribed by OpenAI, then I take it from there." : "Speak"}
    >
      <span aria-hidden>🎙️</span>
      Speak
    </button>
  );
}

function Level({ level }: { level: number }) {
  const bars = [0.55, 1, 0.75];
  return (
    <span aria-hidden className="flex h-4 items-center gap-[2px]">
      {bars.map((w, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full bg-paper/90 transition-[height] duration-100"
          style={{ height: `${Math.max(3, Math.round(4 + level * w * 12))}px` }}
        />
      ))}
    </span>
  );
}

/** Small print under the composer: who hears you, and any hiccup. */
export function VoiceNote({ voice, dark }: { voice: Voice; dark?: boolean }) {
  if (voice.error) {
    return (
      <p role="alert" className={`px-2 pt-2 text-xs ${dark ? "text-amber-soft" : "text-[#7A5418]"}`}>
        🎙️ {voice.error}
      </p>
    );
  }
  if (voice.engine !== "openai" || !(voice.listening || voice.transcribing)) return null;
  return (
    <p className={`px-2 pt-2 text-xs ${dark ? "text-paper/50" : "text-navy/50"}`}>
      🔒 Your voice goes to OpenAI only to be turned into text. This app doesn&apos;t store the recording.
    </p>
  );
}
