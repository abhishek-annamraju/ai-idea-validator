"use client";

import { useEffect, useRef, useState } from "react";
import { cleanHighlight } from "@/lib/notes";
import { useIdeaStore } from "@/lib/store";
import type { Idea, IdeaNote } from "@/lib/types";

/**
 * Highlight any text inside and keep it: a small "Add to my notes" button
 * appears by the selection. Where it came from is read off the nearest
 * `data-note-from` (a finding card says whose finding it is), else `from`.
 */
export function HighlightToNotes({ ideaId, from, href, className = "", children }: { ideaId: string; from: string; href?: string; className?: string; children: React.ReactNode }) {
  const addNote = useIdeaStore((s) => s.addNote);
  const box = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<{ text: string; from: string; x: number; y: number } | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const read = () => {
      const sel = window.getSelection();
      const el = box.current;
      if (!sel || sel.isCollapsed || !el || sel.rangeCount === 0) return setPick(null);
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) return setPick(null);
      const text = cleanHighlight(sel.toString());
      if (text.length < 3) return setPick(null);
      const node = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      const source = node?.closest<HTMLElement>("[data-note-from]")?.dataset.noteFrom ?? from;
      const r = range.getBoundingClientRect();
      setSaved(false);
      setPick({ text, from: source, x: Math.min(window.innerWidth - 100, Math.max(100, r.left + r.width / 2)), y: Math.max(56, r.top) });
    };
    const later = () => window.setTimeout(read, 0);
    const clear = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) setPick(null);
    };
    document.addEventListener("mouseup", later);
    document.addEventListener("touchend", later);
    document.addEventListener("keyup", later);
    document.addEventListener("selectionchange", clear);
    window.addEventListener("scroll", clear, true);
    return () => {
      document.removeEventListener("mouseup", later);
      document.removeEventListener("touchend", later);
      document.removeEventListener("keyup", later);
      document.removeEventListener("selectionchange", clear);
      window.removeEventListener("scroll", clear, true);
    };
  }, [from]);

  return (
    <div ref={box} className={className}>
      {children}
      {pick && (
        <button
          type="button"
          // keep the selection while clicking
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            addNote(ideaId, { text: pick.text, kind: "highlight", from: pick.from, href });
            setSaved(true);
            window.setTimeout(() => {
              window.getSelection()?.removeAllRanges();
              setPick(null);
            }, 900);
          }}
          className="fixed z-[60] -translate-x-1/2 -translate-y-[calc(100%+8px)] animate-pop rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-paper shadow-lift"
          style={{ left: pick.x, top: pick.y }}
        >
          {saved ? "✓ Added to my notes" : "📝 Add to my notes"}
        </button>
      )}
    </div>
  );
}

function NoteItem({ n, onRemove }: { n: IdeaNote; onRemove: () => void }) {
  return (
    <li className="group rounded-xl border border-stone/70 bg-paper px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-navy/55">
        <span className="min-w-0 truncate">
          {n.kind === "summary" ? "🧾" : "🖍️"} {n.from} · {new Date(n.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
        </span>
        <button type="button" onClick={onRemove} className="shrink-0 rounded-full px-1.5 opacity-60 hover:bg-coral-soft hover:text-coral hover:opacity-100" aria-label="Remove this note">
          ✕
        </button>
      </div>
      <p className="mt-1 whitespace-pre-line text-sm leading-snug text-ink/85">{n.text}</p>
    </li>
  );
}

const EMPTY = "Highlight any text in the research report, or save a quick summary in a chat, and it lands here.";

/** "📝 My notes": a button (top right) that opens what you've kept. */
export function MyNotes({ idea, className = "" }: { idea: Idea; className?: string }) {
  const removeNote = useIdeaStore((s) => s.removeNote);
  const notes = idea.notes ?? [];
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState(false);
  const count = useRef(notes.length);
  const wrap = useRef<HTMLDivElement>(null);

  // A new note makes the button pop, so you see where it went.
  useEffect(() => {
    if (notes.length > count.current) {
      setBump(true);
      const t = window.setTimeout(() => setBump(false), 900);
      count.current = notes.length;
      return () => window.clearTimeout(t);
    }
    count.current = notes.length;
  }, [notes.length]);

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    // On phones the Observatory phone sits in the top-right corner: leave it room.
    <div ref={wrap} className={`relative max-sm:mr-14 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-full bg-paper/90 px-3 py-1.5 text-sm font-medium text-ink shadow-card backdrop-blur transition-transform hover:bg-paper ${bump ? "scale-110 ring-2 ring-indigo/50" : ""}`}
      >
        <span aria-hidden>📝</span> My notes
        <span className="rounded-full bg-indigo-soft px-1.5 text-xs font-semibold text-indigo-deep">{notes.length}</span>
      </button>
      {open && (
        <div role="dialog" aria-label="My notes" className="absolute right-0 top-full z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-stone bg-warmbg p-3 shadow-lift max-sm:fixed max-sm:inset-x-4 max-sm:top-20 max-sm:mt-0 max-sm:w-auto">
          <div className="flex items-center justify-between gap-2 px-1 pb-2">
            <p className="font-display text-base font-semibold text-ink">My notes</p>
            {notes.length > 0 && (
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(notes.map((n) => `${n.text}\n— ${n.from}`).join("\n\n"))}
                className="text-xs font-medium text-indigo hover:underline"
              >
                Copy all
              </button>
            )}
          </div>
          {notes.length ? (
            <ul className="scroll-slim max-h-[60vh] space-y-2 overflow-y-auto pr-1">
              {[...notes].reverse().map((n) => (
                <NoteItem key={n.id} n={n} onRemove={() => removeNote(idea.id, n.id)} />
              ))}
            </ul>
          ) : (
            <p className="px-1 pb-1 text-sm text-navy/60">{EMPTY}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Everything Detailed: your notes, as a section. */
export function NotesSection({ idea }: { idea: Idea }) {
  const removeNote = useIdeaStore((s) => s.removeNote);
  const notes = idea.notes ?? [];
  return (
    <section aria-labelledby="notes-h" className="card px-5 py-4">
      <p id="notes-h" className="label-eyebrow">
        📝 My notes · {notes.length}
      </p>
      <p className="text-xs text-navy/60">Passages you highlighted and summaries you saved along the way.</p>
      {notes.length ? (
        <ul className="scroll-slim mt-3 max-h-[28rem] space-y-2 overflow-y-auto pr-1">
          {[...notes].reverse().map((n) => (
            <NoteItem key={n.id} n={n} onRemove={() => removeNote(idea.id, n.id)} />
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm italic text-navy/55">{EMPTY}</p>
      )}
    </section>
  );
}
