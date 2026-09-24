"use client";

import { useEffect, useState } from "react";
import { ideaSync, useIdeaStore } from "@/lib/store";
import type { SaveStatus as Status } from "@/lib/ideas/serverStorage";

/**
 * Where your ideas stand with your account: a quiet "Saving…" while changes go
 * up, a clear note if they can't be loaded or saved, and a one-time "moved N
 * ideas" when this browser's old ideas were brought into your account. Also
 * warns before leaving with unsaved changes. Renders nothing when not logged in.
 */
export function SaveStatus() {
  const [s, setS] = useState<Status>(() => ideaSync?.status() ?? { state: "idle" });
  const loadError = useIdeaStore((x) => x.loadError);
  const [showSaving, setShowSaving] = useState(false);
  const [moved, setMoved] = useState<number | null>(null);

  useEffect(() => {
    if (!ideaSync) return;
    const off = ideaSync.subscribe((next) => {
      setS(next);
      if (next.moved) setMoved(next.moved);
    });
    const warn = (e: BeforeUnloadEvent) => {
      if (!ideaSync?.hasPending()) return;
      void ideaSync.flushNow();
      e.preventDefault();
      e.returnValue = "";
    };
    const hide = () => {
      if (document.visibilityState === "hidden") void ideaSync?.flushNow();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hide);
    return () => {
      off();
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  // Only mention saving if it takes a moment (no flicker on every change).
  useEffect(() => {
    if (s.state !== "saving") return setShowSaving(false);
    const t = setTimeout(() => setShowSaving(true), 1200);
    return () => clearTimeout(t);
  }, [s.state]);

  useEffect(() => {
    if (!moved) return;
    const t = setTimeout(() => setMoved(null), 7000);
    return () => clearTimeout(t);
  }, [moved]);

  if (!ideaSync) return null;

  const pill = "fixed bottom-3 right-3 z-[60] max-w-[calc(100vw-1.5rem)] rounded-full px-3.5 py-2 text-xs shadow-lift backdrop-blur";

  if (loadError) {
    return (
      <div role="alert" className={`${pill} flex items-center gap-2 rounded-2xl bg-coral-soft/95 text-[#8A3B2E]`}>
        <span>⚠️ {loadError}</span>
        {/log in/i.test(loadError) ? (
          <a href="/login" className="font-semibold underline underline-offset-2">
            Log in
          </a>
        ) : (
          <button onClick={() => void useIdeaStore.persist.rehydrate()} className="font-semibold underline underline-offset-2">
            Try again
          </button>
        )}
      </div>
    );
  }
  if (s.state === "error") {
    return (
      <div role="status" className={`${pill} flex items-center gap-2 rounded-2xl bg-amber-soft/95 text-[#7A5418]`}>
        <span>⏳ Not saved yet: {s.error} {s.relogin ? "" : "Retrying…"}</span>
        {s.relogin && (
          <a href="/login" className="font-semibold underline underline-offset-2">
            Log in again
          </a>
        )}
      </div>
    );
  }
  if (moved) {
    return (
      <div role="status" className={`${pill} bg-moss-soft/95 text-ink`}>
        ✓ Moved {moved} idea{moved === 1 ? "" : "s"} from this browser into your account.
      </div>
    );
  }
  if (showSaving) {
    return (
      <div role="status" className={`${pill} bg-paper/90 text-navy/70`}>
        Saving…
      </div>
    );
  }
  return null;
}
