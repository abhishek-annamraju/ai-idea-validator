"use client";

import { useEffect, useState } from "react";

export interface FeedbackAbout {
  personaId: string;
  personaName: string;
  ideaId: string;
  ideaTitle: string;
  /** The conversation or research session (so it's asked once per discussion). */
  sessionId?: string;
}

const ASKED_KEY = "ei-feedback-asked-v1";
const asked = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(ASKED_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};
const markAsked = (id: string) => {
  try {
    localStorage.setItem(ASKED_KEY, JSON.stringify([...asked(), id].slice(-300)));
  } catch {
    /* private mode: they may be asked again, that's all */
  }
};

/** The email they gave last time, so they don't have to type it again (this browser only). */
const EMAIL_KEY = "ei-feedback-email-v1";
const savedEmail = () => {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? "";
  } catch {
    return "";
  }
};
const looksLikeEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e.trim());

const FACES = ["😞", "😕", "😐", "🙂", "🤩"];
const LABELS = ["Not useful", "A little useful", "Okay", "Useful", "Really useful"];

/** After a finished discussion: how useful was it (1–5), and anything to add. Logged for the admin. */
export function FeedbackCard({ about }: { about: FeedbackAbout }) {
  const key = about.sessionId ?? `${about.ideaId}:${about.personaId}`;
  const [hidden, setHidden] = useState(true);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  useEffect(() => setHidden(asked().includes(key)), [key]);
  useEffect(() => setEmail(savedEmail()), []);
  if (hidden && state !== "sent") return null;

  async function send() {
    if (!rating) return;
    if (email.trim() && !looksLikeEmail(email)) {
      setError("That email doesn't look right.");
      setState("error");
      return;
    }
    setState("sending");
    setError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ persona: about.personaId, personaName: about.personaName, ideaId: about.ideaId, ideaTitle: about.ideaTitle, sessionId: about.sessionId, rating, comment, email: email.trim() }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error);
      markAsked(key);
      try {
        if (email.trim()) localStorage.setItem(EMAIL_KEY, email.trim());
      } catch {
        /* not remembered, that's all */
      }
      setState("sent");
    } catch (e) {
      setError((e as Error).message || null);
      setState("error");
    }
  }

  if (state === "sent")
    return <p className="mt-5 rounded-2xl bg-moss-soft/60 px-4 py-3 text-sm text-ink/80">Thanks, that helps us make these conversations better. 🙏</p>;

  return (
    <section aria-label="Your feedback" className="mt-5 rounded-2xl border border-stone bg-warmbg/70 p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-ink">How useful was your time with {about.personaName}?</p>
        <button
          type="button"
          onClick={() => {
            markAsked(key);
            setHidden(true);
          }}
          className="text-xs text-navy/50 hover:text-ink"
        >
          Skip
        </button>
      </div>
      <div role="radiogroup" aria-label="Rating" className="mt-2 flex gap-1.5">
        {FACES.map((f, i) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={rating === i + 1}
            aria-label={LABELS[i]}
            title={LABELS[i]}
            onClick={() => setRating(i + 1)}
            className={`grid h-10 w-10 place-items-center rounded-full text-xl transition-transform ${rating === i + 1 ? "scale-110 bg-indigo-soft ring-2 ring-indigo" : "bg-paper hover:scale-105"}`}
          >
            {f}
          </button>
        ))}
      </div>
      {rating > 0 && (
        <>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="Anything that worked, or didn't? (optional)"
            className="field mt-3 resize-none text-sm"
            aria-label="Your comments"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (state === "error") setState("idle");
            }}
            maxLength={254}
            autoComplete="email"
            inputMode="email"
            placeholder="Your email, if we can follow up (optional)"
            className="field mt-2 text-sm"
            aria-label="Your email (optional)"
          />
          <div className="mt-2 flex items-center gap-3">
            <button type="button" onClick={() => void send()} disabled={state === "sending"} className="btn-primary !px-4 !py-1.5 text-sm">
              {state === "sending" ? "Sending…" : "Send feedback"}
            </button>
            {state === "error" && <span className="text-xs text-coral">{error ?? "Couldn't send it just now. Try again?"}</span>}
          </div>
        </>
      )}
    </section>
  );
}
