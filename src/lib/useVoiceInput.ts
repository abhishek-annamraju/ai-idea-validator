"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { transcribe, transcriptionAvailable } from "./client";
import { useSpeech } from "./useSpeech";
import { MAX_RECORDING_SECONDS, RECORDING_BITRATE, pickRecordingMime } from "./voice";

/**
 * Voice input, speech first and then words. With OpenAI configured on the
 * server, we record a clip, have `gpt-transcribe` turn it into text, and hand
 * that text on (only then does anything go to Claude). Without it we fall back
 * to the browser's own speech recognition, and without either, typing works.
 */

export type VoiceEngine = "openai" | "browser" | "none";
export type VoiceStatus = "idle" | "recording" | "transcribing";

export function useVoiceInput(onText: (text: string, isFinal: boolean, engine: VoiceEngine) => void) {
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const browser = useSpeech((t, isFinal) => onTextRef.current(t, isFinal, "browser"));
  const [engine, setEngine] = useState<VoiceEngine>("none");
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const rec = useRef<{
    recorder: MediaRecorder;
    stream: MediaStream;
    chunks: Blob[];
    startedAt: number;
    timer: ReturnType<typeof setInterval>;
    audio?: AudioContext;
    raf?: number;
    cancelled: boolean;
  } | null>(null);

  // Which engine can we use here?
  useEffect(() => {
    let alive = true;
    const canRecord =
      typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== "undefined";
    void transcriptionAvailable().then((ok) => {
      if (!alive) return;
      setEngine(ok && canRecord ? "openai" : browser.supported ? "browser" : "none");
      setChecked(true);
    });
    return () => {
      alive = false;
    };
  }, [browser.supported]);

  // Errors are gentle and go away on their own.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(t);
  }, [error]);

  const teardown = useCallback(() => {
    const r = rec.current;
    if (!r) return;
    clearInterval(r.timer);
    if (r.raf) cancelAnimationFrame(r.raf);
    r.stream.getTracks().forEach((t) => t.stop());
    void r.audio?.close().catch(() => {});
    setLevel(0);
  }, []);

  const finish = useCallback(async () => {
    const r = rec.current;
    if (!r) return;
    teardown();
    rec.current = null;
    const took = (Date.now() - r.startedAt) / 1000;
    const blob = new Blob(r.chunks, { type: r.recorder.mimeType || r.chunks[0]?.type || "audio/webm" });
    if (r.cancelled) {
      setStatus("idle");
      return;
    }
    if (took < 0.6 || blob.size < 800) {
      setStatus("idle");
      setError("That was too quick to catch. Hold on a moment longer and try again.");
      return;
    }
    setStatus("transcribing");
    try {
      const res = await transcribe(blob);
      if (!res.available) {
        setEngine(browser.supported ? "browser" : "none");
        setError("Voice transcription isn't set up right now. Try again, or type it.");
      } else if (res.text) {
        onTextRef.current(res.text, true, "openai");
      } else {
        setError("I didn't catch any words there. Try again?");
      }
    } catch {
      setError("I couldn't transcribe that. Try again, or type it.");
    } finally {
      setStatus("idle");
    }
  }, [browser.supported, teardown]);

  const startRecording = useCallback(async () => {
    if (rec.current) return;
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
    } catch {
      setError("I can't hear you: the microphone is blocked. Allow it in your browser, or type instead.");
      return;
    }
    const mimeType = pickRecordingMime((m) => MediaRecorder.isTypeSupported(m));
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: RECORDING_BITRATE });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setError("Recording isn't supported in this browser. Typing works perfectly.");
      return;
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => void finish();

    const startedAt = Date.now();
    const timer = setInterval(() => {
      const s = (Date.now() - startedAt) / 1000;
      setSeconds(s);
      if (s >= MAX_RECORDING_SECONDS && recorder.state === "recording") recorder.stop();
    }, 250);
    rec.current = { recorder, stream, chunks, startedAt, timer, cancelled: false };

    // A little live level so you can see it's hearing you.
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audio = new Ctx();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (t: number) => {
        if (!rec.current) return;
        if (t - last > 90) {
          last = t;
          analyser.getByteTimeDomainData(buf);
          let peak = 0;
          for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
          setLevel(Math.min(1, peak / 64));
        }
        rec.current.raf = requestAnimationFrame(tick);
      };
      rec.current.audio = audio;
      rec.current.raf = requestAnimationFrame(tick);
    } catch {
      /* the meter is a nicety */
    }

    setSeconds(0);
    setStatus("recording");
    recorder.start(1000);
  }, [finish]);

  const start = useCallback(() => {
    if (engine === "openai") void startRecording();
    else if (engine === "browser") browser.start();
  }, [engine, startRecording, browser]);

  /** Stop listening. With OpenAI this sends the clip off to be transcribed. */
  const stop = useCallback(() => {
    const r = rec.current;
    if (r && r.recorder.state !== "inactive") r.recorder.stop();
    browser.stop();
  }, [browser]);

  /** Stop and throw the recording away. */
  const cancel = useCallback(() => {
    const r = rec.current;
    if (r) {
      r.cancelled = true;
      if (r.recorder.state !== "inactive") r.recorder.stop();
      else {
        teardown();
        rec.current = null;
        setStatus("idle");
      }
    }
    browser.stop();
  }, [browser, teardown]);

  useEffect(
    () => () => {
      const r = rec.current;
      if (!r) return;
      r.cancelled = true;
      try {
        if (r.recorder.state !== "inactive") r.recorder.stop();
      } catch {
        /* ignore */
      }
      clearInterval(r.timer);
      if (r.raf) cancelAnimationFrame(r.raf);
      r.stream.getTracks().forEach((t) => t.stop());
      void r.audio?.close().catch(() => {});
    },
    [],
  );

  const recording = status === "recording" || (engine === "browser" && browser.listening);
  return {
    /** Which engine is in use: "openai" (record → gpt-transcribe), "browser", or "none". */
    engine,
    checked,
    supported: engine !== "none",
    /** Listening to you right now. */
    listening: recording,
    transcribing: status === "transcribing",
    busy: recording || status === "transcribing",
    seconds,
    maxSeconds: MAX_RECORDING_SECONDS,
    level,
    error,
    start,
    stop,
    cancel,
  };
}
