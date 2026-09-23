/**
 * Shared bits of voice input. When the server has an OpenAI key, speech is
 * recorded in the browser, transcribed by `gpt-transcribe`, and only then does
 * the text go on to Claude (structuring your idea, or your turn in a
 * conversation). Without a key the browser's own speech recognition is used.
 */

/** Longest single recording. Keeps uploads small (well under the 4 MB cap below). */
export const MAX_RECORDING_SECONDS = 180;

/**
 * Largest upload the route accepts. OpenAI allows 25 MB, but serverless request
 * bodies are capped lower (Vercel: 4.5 MB); 3 minutes of speech is ~1 MB.
 */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;

/** Speech-friendly bitrate: plenty for transcription, tiny files. */
export const RECORDING_BITRATE = 48_000;

/** In order of preference; the first the browser can record is used. */
export const AUDIO_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/wav",
];

/** OpenAI infers the format from the file name, so give it the right extension. */
export function extensionForMime(mime: string): string | null {
  const base = mime.split(";")[0].trim().toLowerCase();
  const map: Record<string, string> = {
    "audio/webm": "webm",
    "video/webm": "webm",
    "audio/mp4": "mp4",
    "video/mp4": "mp4",
    "audio/x-m4a": "m4a",
    "audio/m4a": "m4a",
    "audio/aac": "m4a",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/flac": "flac",
    "audio/x-flac": "flac",
  };
  return map[base] ?? null;
}

export function pickRecordingMime(isSupported: (mime: string) => boolean): string | undefined {
  return AUDIO_MIME_CANDIDATES.find((m) => {
    try {
      return isSupported(m);
    } catch {
      return false;
    }
  });
}

/** Tidy a transcript: trim, collapse whitespace, drop a lone filler like "you" or "." */
export function cleanTranscript(text: string): string {
  const t = (text || "").replace(/\s+/g, " ").trim();
  if (!t || /^[\s.,!?…-]*$/.test(t)) return "";
  return t;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
