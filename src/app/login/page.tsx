"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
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
              autoFocus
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
        <Link href="/need" className="mt-4 inline-flex w-full items-center justify-center gap-3 rounded-full bg-gradient-to-r from-indigo via-[#7B6FE0] to-teal px-5 py-3 text-base font-semibold text-paper shadow-[0_8px_30px_-6px_rgba(98,87,217,0.6)] ring-2 ring-indigo/30 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_36px_-6px_rgba(98,87,217,0.75)]">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-paper/90 text-sm text-indigo-deep">
            ▶
          </span>
          <span className="text-left leading-tight">
            Why do you need this?
            <span className="block text-xs font-medium text-paper/80">Chat vs. tools vs. an investigation, in 2 minutes</span>
          </span>
        </Link>
      </div>
      </div>
    </main>
  );
}
