"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Companion } from "@/components/Companion";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { RotatingWord } from "@/components/RotatingWord";
import { safeNext } from "@/lib/auth/next";

/** The way in. Invite-only: no sign-up, just the account someone made for you. */
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guest, setGuest] = useState(false);
  const [guestName, setGuestName] = useState("");
  const userField = useRef<HTMLInputElement>(null);
  // Focus the username only when the form sits beside the hero: on narrower screens it's below it, and focusing would scroll past "Why do you need this?".
  useEffect(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) userField.current?.focus();
  }, []);

  async function enterAsGuest(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !guestName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/guest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: guestName }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Couldn't start a guest session. Try again.");
        setBusy(false);
        return;
      }
      window.location.assign(safeNext(params.get("next")));
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Couldn't log you in. Try again.");
        setBusy(false);
        return;
      }
      // A full load, so the app opens with your own ideas.
      window.location.assign(safeNext(params.get("next")));
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <main className="relative grid min-h-dvh place-items-center px-4 py-6 sm:py-10">
      <SceneBackdrop src="/scenes/living-room-blur.webp" overlay="bg-gradient-to-b from-warmbg/60 via-warmbg/80 to-warmbg" />
      <div className="relative z-10 grid w-full max-w-6xl items-center gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
        {/* What this is, before you log in */}
        <section className="animate-risein text-center lg:text-left">
          <h2 className="font-display font-semibold tracking-tight text-ink">
            <span className="block text-xl text-navy/40 sm:text-3xl">
              <span className="line-through decoration-coral decoration-[3px]">Validate</span>
            </span>
            <RotatingWord className="!grid w-fit text-4xl leading-[1.02] text-indigo max-lg:mx-auto sm:text-7xl xl:text-8xl" words={["Discuss", "Investigate", "Improve", "Iterate"]} />
            <span className="block text-3xl leading-[1.05] sm:text-6xl">your ideas.</span>
          </h2>
          <p className="mt-3 font-display text-lg font-semibold text-[#7A5418] sm:mt-4 sm:text-2xl">From a concept in mind to actionable reality.</p>
          <p className="mx-auto mt-3 hidden max-w-lg text-base text-ink/70 text-balance sm:block sm:text-lg lg:mx-0">
            Take an idea from a vague thought to a clearer, evidence-backed understanding, and a concrete next thing to actually test. Don&apos;t validate it.{" "}
            <span className="font-medium text-ink">Investigate it.</span>
          </p>
          <WhyFirst />
        </section>
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-5 flex flex-col items-center text-center">
          <Companion size={72} state="idle" />
          <h1 className="mt-3 font-display text-2xl font-semibold text-ink">Welcome back</h1>
          <p className="mt-1 text-sm text-navy/65">Log in to keep investigating your ideas.</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 bg-paper/95 p-5 backdrop-blur sm:p-6" noValidate>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Username</span>
            <input
              className="field"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              ref={userField}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-ink">Password</span>
            <input
              className="field"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <p role="alert" className="rounded-xl bg-coral-soft/70 px-3 py-2 text-sm text-[#8A3B2E]">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy || !username.trim() || !password} className="btn-primary w-full">
            {busy ? "Logging in…" : "Log in"}
          </button>
        </form>
        {/* No account: come in as a guest, with just your name */}
        {guest ? (
          <form onSubmit={enterAsGuest} className="card mt-3 space-y-3 bg-paper/95 p-5 backdrop-blur" noValidate>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-ink">Your name</span>
              <input className="field" name="guest-name" autoComplete="name" value={guestName} onChange={(e) => setGuestName(e.target.value)} maxLength={40} autoFocus />
            </label>
            <button type="submit" disabled={busy || !guestName.trim()} className="btn-primary w-full">
              {busy ? "Opening…" : "Continue as a guest"}
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setGuest(true)} className="btn-ghost mt-3 w-full">
            👋 Continue as a guest
          </button>
        )}
        <p className="mt-4 text-center text-xs text-navy/55">No account? Continue as a guest, or ask whoever runs this app to add you.</p>
      </div>
      </div>
    </main>
  );
}

/**
 * "First time here? Check this out first": the way into /need, right under the
 * headline where the eye already is, with a small looping preview of its three
 * columns (a chat that never ends, tools that pile up, an investigation that
 * gets clearer).
 */
function WhyFirst() {
  const at = (i: number) => ({ animationDelay: `${i * 0.45}s` });
  return (
    <div className="mt-6 w-full max-w-2xl max-lg:mx-auto sm:mt-8">
      <p className="inline-flex -rotate-2 items-center gap-2 rounded-full bg-[#FFE9A8] px-3.5 py-1.5 text-sm font-semibold text-[#7A5418] shadow-card">
        <span aria-hidden>👋</span> First time here? Check this out first
        <span aria-hidden className="inline-block animate-bob">↓</span>
      </p>
      <Link
        href="/need"
        className="group mt-3 flex items-center gap-4 rounded-[1.75rem] bg-gradient-to-r from-indigo via-[#7B6FE0] to-teal px-4 py-4 text-left text-paper shadow-[0_12px_40px_-8px_rgba(98,87,217,0.65)] ring-2 ring-indigo/30 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_48px_-8px_rgba(98,87,217,0.8)] sm:gap-5 sm:px-6 sm:py-5"
      >
        <span aria-hidden className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full bg-paper text-xl text-indigo-deep shadow-card sm:h-16 sm:w-16 sm:text-2xl">
          <span className="absolute inset-0 animate-pulsering rounded-full bg-paper/70" />
          <span className="relative translate-x-0.5">▶</span>
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block whitespace-nowrap font-display text-xl font-semibold sm:text-2xl">Why do you need this?</span>
          <span className="mt-1 block text-sm font-medium text-paper/85">Chat vs. tools vs. an investigation, in 2 minutes</span>
        </span>
        {/* The three columns, in miniature */}
        <span aria-hidden className="hidden shrink-0 grid-cols-3 gap-1.5 rounded-2xl bg-paper/15 p-1.5 sm:grid">
          {[
            { label: "Chat", items: ["w-7 self-end bg-indigo/35", "w-9 bg-stone", "w-6 self-end bg-indigo/35", "w-10 bg-stone", "w-8 self-end bg-indigo/35"], shape: "h-2 rounded-full" },
            { label: "Tools", items: ["w-8 -rotate-6 bg-[#FFE08A]", "w-9 rotate-3 bg-[#BFE3F0]", "w-7 -rotate-3 bg-[#F6C6B8]", "w-9 rotate-6 bg-[#D9CCF7]", "w-8 -rotate-2 bg-[#FFE08A]"], shape: "h-2.5 rounded-sm" },
            { label: "Investigate", items: ["check", "check", "check", "check"], shape: "" },
          ].map((col) => (
            <span key={col.label} className="flex w-12 flex-col items-center">
              <span className="flex h-16 w-full flex-col gap-1 overflow-hidden rounded-lg bg-paper/95 p-1.5">
                {col.items.map((it, i) =>
                  it === "check" ? (
                    <span key={i} className="flex animate-loopin items-center gap-1" style={at(i + 1)}>
                      <span className="text-[8px] font-bold leading-none text-teal">✓</span>
                      <span className="h-1.5 flex-1 rounded-full bg-teal/40" />
                    </span>
                  ) : (
                    <span key={i} className={`block shrink-0 animate-loopin ${col.shape} ${it}`} style={at(i)} />
                  ),
                )}
              </span>
              <span className="mt-1 text-[9px] font-semibold text-paper/90">{col.label}</span>
            </span>
          ))}
        </span>
      </Link>
    </div>
  );
}
