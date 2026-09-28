"use client";

import { useEffect, useState } from "react";
import { QUICK_FORM, type QuickAnswers } from "@/lib/feedbackForm";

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

/**
 * After a finished discussion: how useful was it (1–5), and anything to add.
 * Logged for the admin. With `always` (the "Give feedback" button) it shows
 * every time it's opened, and `onDone` closes it after sending or skipping.
 */
export function FeedbackCard({ about, always = false, question, onDone }: { about: FeedbackAbout; always?: boolean; question?: string; onDone?: () => void }) {
  const key = about.sessionId ?? `${about.ideaId}:${about.personaId}`;
  const [hidden, setHidden] = useState(true);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [email, setEmail] = useState("");
  const [answers, setAnswers] = useState<QuickAnswers>({});
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  useEffect(() => setHidden(!always && asked().includes(key)), [key, always]);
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
        body: JSON.stringify({ persona: about.personaId, personaName: about.personaName, ideaId: about.ideaId, ideaTitle: about.ideaTitle, sessionId: about.sessionId, rating, comment, email: email.trim(), answers: always ? answers : undefined }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error);
      if (!always) markAsked(key);
      try {
        if (email.trim()) localStorage.setItem(EMAIL_KEY, email.trim());
      } catch {
        /* not remembered, that's all */
      }
      setState("sent");
      if (onDone) window.setTimeout(onDone, 1800);
    } catch (e) {
      setError((e as Error).message || null);
      setState("error");
    }
  }

  if (state === "sent")
    return (
      <p role="status" className={`${always ? "" : "mt-5 "}rounded-2xl bg-moss-soft/60 px-4 py-3 text-sm text-ink/80`}>
        Thanks, that helps us make {always ? "the app" : "these conversations"} better. 🙏
      </p>
    );

  return (
    <section aria-label="Your feedback" className={`${always ? "" : "mt-5 "}rounded-2xl border border-stone bg-warmbg/70 p-4`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-ink">{question ?? `How useful was your time with ${about.personaName}?`}</p>
        <button
          type="button"
          onClick={() => {
            if (!always) markAsked(key);
            setHidden(true);
            onDone?.();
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
      {(always || rating > 0) && (
        <>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={always ? 3 : 2}
            maxLength={2000}
            placeholder={always ? "Tell us anything: what worked, what didn't, what you'd love to see (optional)" : "Anything that worked, or didn't? (optional)"}
            className="field mt-3 resize-none text-sm"
            aria-label="Your comments"
          />
          {always && (
            // The short form: a tap each, all optional.
            <div className="mt-3 space-y-2.5">
              {QUICK_FORM.map((q) => (
                <fieldset key={q.id}>
                  <legend className="text-xs font-semibold text-ink/80">
                    {q.question}
                    {q.multi && <span className="font-normal text-navy/50"> (pick any)</span>}
                  </legend>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {q.options.map((o) => {
                      const on = answers[q.id]?.includes(o) ?? false;
                      return (
                        <button
                          key={o}
                          type="button"
                          aria-pressed={on}
                          onClick={() =>
                            setAnswers((a) => {
                              const cur = a[q.id] ?? [];
                              const next = q.multi ? (on ? cur.filter((x) => x !== o) : [...cur, o]) : on ? [] : [o];
                              return { ...a, [q.id]: next };
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${on ? "border-indigo bg-indigo-soft font-medium text-indigo-deep" : "border-stone bg-paper text-navy/75 hover:border-indigo/50"}`}
                        >
                          {o}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}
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
            <button type="button" onClick={() => void send()} disabled={state === "sending" || !rating} className="btn-primary shrink-0 whitespace-nowrap !px-4 !py-1.5 text-sm">
              {state === "sending" ? "Sending…" : "Send feedback"}
            </button>
            {!rating && <span className="text-xs text-navy/55">Pick a face above to send.</span>}
            {state === "error" && <span className="text-xs text-coral">{error ?? "Couldn't send it just now. Try again?"}</span>}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * "Give feedback", any time: opens the same feedback box in a small pop-up,
 * about the app as a whole (and the idea you're on, if any). Logged for the
 * admin like the rest.
 */
export function GiveFeedback({ idea, className = "" }: { idea?: { id: string; title: string }; className?: string }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <>
      <button
        type="button"
        onClick={() => (setRound((r) => r + 1), setOpen(true))}
        aria-label="Give feedback"
        className={`inline-flex items-center gap-1.5 rounded-full border border-indigo/30 bg-paper/90 px-3 py-1.5 text-sm font-medium text-indigo-deep shadow-card backdrop-blur transition-colors hover:border-indigo hover:bg-paper ${className}`}
      >
        <span aria-hidden>💬</span>
        <span className="hidden sm:inline">Give feedback</span>
      </button>
      {open && (
        <div className="fixed inset-0 z-[75] grid place-items-center bg-ink/35 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Give feedback" className="scroll-slim max-h-[90dvh] w-full max-w-md animate-pop overflow-y-auto rounded-3xl bg-paper p-3 shadow-lift">
            <FeedbackCard
              key={round}
              always
              question="How is the app working for you?"
              about={{ personaId: "app", personaName: "General (the app)", ideaId: idea?.id ?? "", ideaTitle: idea?.title ?? "" }}
              onDone={() => setOpen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}
