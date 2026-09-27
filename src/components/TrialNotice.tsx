"use client";

import { useEffect, useState } from "react";

const HEADER = "x-ei-trial";
const MESSAGE = "Your trial usage has been reached. Thanks for investigating with us!";

/**
 * When the trial is used up, every AI route answers with a "trial reached"
 * header. This listens for it (on any request the app makes) and says so once,
 * plainly, instead of a feature quietly failing.
 */
export function TrialNotice() {
  const [reached, setReached] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const w = window as Window & { __eiTrialFetch?: boolean };
    if (w.__eiTrialFetch) return;
    w.__eiTrialFetch = true;
    const original = window.fetch.bind(window);
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await original(...args);
      if (res.status === 402 && res.headers.get(HEADER) === "reached") {
        setReached(true);
        setOpen(true);
      }
      return res;
    };
  }, []);

  if (!reached) return null;
  return open ? (
    <div role="alertdialog" aria-modal="true" aria-label="Trial usage reached" className="fixed inset-0 z-[80] grid place-items-center bg-ink/40 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-sm animate-pop bg-paper p-6 text-center">
        <p aria-hidden className="text-4xl">🌱</p>
        <h2 className="mt-2 font-display text-xl font-semibold text-ink">Trial usage reached</h2>
        <p className="mt-2 text-sm text-navy/70">{MESSAGE} Everything you&apos;ve done so far stays here for you to read.</p>
        <button type="button" onClick={() => setOpen(false)} className="btn-primary mt-4 w-full">
          Okay
        </button>
      </div>
    </div>
  ) : (
    <button type="button" onClick={() => setOpen(true)} className="fixed bottom-3 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-medium text-paper shadow-lift">
      🌱 Trial usage reached
    </button>
  );
}
