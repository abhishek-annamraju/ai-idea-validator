"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Companion } from "@/components/Companion";
import { SceneBackdrop } from "@/components/SceneBackdrop";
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
    <main className="relative grid min-h-dvh place-items-center px-4 py-10">
      <SceneBackdrop src="/scenes/living-room-blur.webp" overlay="bg-gradient-to-b from-warmbg/60 via-warmbg/80 to-warmbg" />
      <div className="relative z-10 w-full max-w-sm">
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
        <p className="mt-4 text-center text-xs text-navy/55">No account? Ask whoever runs this app to add you.</p>
        <p className="mt-2 text-center text-sm">
          <Link href="/why" className="font-medium text-indigo hover:underline">
            ▶ Why this investigator?
          </Link>
        </p>
      </div>
    </main>
  );
}
