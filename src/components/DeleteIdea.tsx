"use client";

import { useEffect, useRef, useState } from "react";
import { useIdeaStore } from "@/lib/store";
import type { Idea } from "@/lib/types";

/**
 * Delete an idea, after a clear "are you sure?". Everything goes with it:
 * conversations, research and evidence. (Your account's copy is removed too.)
 */
export function DeleteIdea({ idea, variant = "icon", onDeleted }: { idea: Idea; variant?: "icon" | "text"; onDeleted?: () => void }) {
  const [asking, setAsking] = useState(false);
  const deleteIdea = useIdeaStore((s) => s.deleteIdea);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asking) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAsking(false);
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setAsking(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [asking]);
  const stop = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div ref={box} className="relative" onClick={stop}>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={() => setAsking((v) => !v)}
          aria-label={`Delete idea: ${idea.structure.headline}`}
          title="Delete idea"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-paper/80 text-sm text-navy/50 shadow-card transition-colors hover:bg-coral-soft hover:text-coral"
        >
          🗑
        </button>
      ) : (
        <button type="button" onClick={() => setAsking((v) => !v)} className="btn-quiet !px-3 !py-1 text-xs text-navy/60 hover:text-coral">
          🗑 Delete idea
        </button>
      )}
      {asking && (
        <div
          role="alertdialog"
          aria-label="Delete this idea?"
          className="absolute right-0 top-full z-40 mt-2 w-72 animate-pop rounded-2xl border border-coral/30 bg-paper p-4 text-left shadow-lift"
        >
          <p className="text-sm font-semibold text-ink">Delete &ldquo;{idea.structure.headline}&rdquo;?</p>
          <p className="mt-1 text-xs text-navy/65">This removes its conversations, research and evidence. It can&apos;t be undone.</p>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setAsking(false)} className="btn-quiet !py-1.5 text-sm">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                deleteIdea(idea.id);
                onDeleted?.();
              }}
              className="btn !py-1.5 bg-coral text-sm font-semibold text-paper hover:bg-[#C45B4F]"
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
