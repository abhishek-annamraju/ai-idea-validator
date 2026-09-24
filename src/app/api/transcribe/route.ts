import { NextRequest, NextResponse } from "next/server";
import { MAX_AUDIO_BYTES, cleanTranscript, extensionForMime } from "@/lib/voice";
import { withUsage } from "@/lib/usage/context";
import { recordUsage } from "@/lib/usage/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Speech → text, before anything reaches Claude. The browser records a short
 * clip and posts it here; we forward it to OpenAI's transcription endpoint
 * (`gpt-transcribe` by default) and return the text. The key never leaves the
 * server, nothing is stored, and the language is auto-detected. The returned
 * text then flows through the normal path (PII redaction → Claude).
 *
 * GET tells the client whether this is configured, so it can fall back to the
 * browser's own speech recognition when it isn't.
 */

const OPENAI_URL = "https://api.openai.com/v1/audio/transcriptions";

function model() {
  return process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-transcribe";
}

function transcriptionAvailable(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export async function GET() {
  return NextResponse.json({ available: transcriptionAvailable() });
}

async function handle(req: NextRequest) {
  if (!transcriptionAvailable()) return NextResponse.json({ available: false }, { status: 503 });

  let audio: FormDataEntryValue | null = null;
  try {
    audio = (await req.formData()).get("audio");
  } catch {
    return NextResponse.json({ error: "Expected multipart form data with an 'audio' file." }, { status: 400 });
  }
  if (!audio || typeof audio === "string") {
    return NextResponse.json({ error: "Missing audio." }, { status: 400 });
  }
  if (audio.size === 0) return NextResponse.json({ text: "" });
  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "That recording is too long. Try a shorter one." }, { status: 413 });
  }
  const ext = extensionForMime(audio.type || "");
  if (!ext) return NextResponse.json({ error: "Unsupported audio format." }, { status: 415 });

  const form = new FormData();
  form.append("file", audio, `speech.${ext}`);
  form.append("model", model());
  form.append("response_format", "json");

  let res: Response;
  try {
    res = await fetch(OPENAI_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return NextResponse.json({ error: "Transcription service unreachable." }, { status: 502 });
  }
  if (!res.ok) {
    // Log the status only (never the audio or the key).
    console.error(`transcribe: OpenAI responded ${res.status}`);
    return NextResponse.json({ error: "Couldn't transcribe that." }, { status: 502 });
  }
  const data = (await res.json().catch(() => null)) as {
    text?: string;
    usage?: { type?: string; input_tokens?: number; output_tokens?: number; seconds?: number };
  } | null;
  await recordUsage({
    provider: "openai",
    model: model(),
    inputTokens: data?.usage?.input_tokens,
    outputTokens: data?.usage?.output_tokens,
    audioSeconds: data?.usage?.seconds,
  });
  return NextResponse.json({ text: cleanTranscript(data?.text ?? ""), available: true });
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "speech-to-text", () => handle(req));
}
