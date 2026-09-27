"use client";

import { useState } from "react";
import { castAs } from "@/lib/buddies";
import { summaryNote, SUMMARY_LINES, type SummaryLine } from "@/lib/notes";
import type { PersonaDefinition } from "@/lib/personas";
import { useIdeaStore } from "@/lib/store";
import type { ChatMessage, Idea } from "@/lib/types";
import { usageHeaders } from "@/lib/usageTags";

/**
 * "Quick summary": mid-conversation, whoever you're talking to sums up where
 * you've got to, in their own voice, and you can keep it in your notes.
 * The card sits just above the composer (its parent is `relative`).
 */
export function QuickSummary({ idea, persona, messages, dark = false, disabled = false }: { idea: Idea; persona: PersonaDefinition; messages: ChatMessage[]; dark?: boolean; disabled?: boolean }) {
  const addNote = useIdeaStore((s) => s.addNote);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ points: string[]; live: boolean; at: number } | null>(null);
  const [kept, setKept] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines: SummaryLine[] = messages
    .filter((m) => (m.role === "user" || m.role === "persona") && m.content.trim())
    .slice(-SUMMARY_LINES)
    .map((m) => ({
      speaker: m.role === "user" ? "You" : (m.speaker && castAs(m.speaker, persona.castNames)?.name) || persona.name,
      text: m.content,
    }));
  const enough = lines.filter((l) => l.speaker !== "You").length >= 2;

  async function run() {
    setBusy(true);
    setError(null);
    setKept(false);
    try {
      const res = await fetch("/api/converse/summary", {
        method: "POST",
        headers: { "content-type": "application/json", ...usageHeaders({ persona: persona.id }) },
        body: JSON.stringify({ personaId: persona.id, name: persona.name, role: persona.role, headline: idea.structure.headline, lines }),
      });
      const data = (await res.json().catch(() => ({}))) as { points?: string[]; live?: boolean; error?: string };
      if (!res.ok || !data.points?.length) throw new Error(data.error ?? "Nothing to summarise yet.");
      setSummary({ points: data.points, live: Boolean(data.live), at: Date.now() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't summarise just now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void run()}
        disabled={disabled || busy || !enough}
        title={enough ? `A quick summary from ${persona.name} of where you've got to` : "Talk a little first"}
        aria-label="Quick summary"
        className={`btn !py-2 ${dark ? "text-paper/80 hover:bg-white/10" : "text-navy/70 hover:bg-stone/60"}`}
      >
        <span aria-hidden>🧾</span>
        <span className="hidden sm:inline">{busy ? "Summarising…" : "Quick summary"}</span>
      </button>
      {(summary || error) && (
        <div
          role="region"
          aria-label={`Quick summary from ${persona.name}`}
          className="absolute inset-x-0 bottom-full z-30 mb-2 animate-risein rounded-2xl border border-stone bg-paper p-4 text-ink shadow-lift"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="label-eyebrow">🧾 {persona.name} · where we&apos;ve got to</p>
            <button type="button" onClick={() => (setSummary(null), setError(null))} className="rounded-full px-1.5 text-navy/50 hover:bg-stone/60" aria-label="Close the summary">
              ✕
            </button>
          </div>
          {error ? (
            <p className="mt-1 text-sm text-coral">{error}</p>
          ) : (
            summary && (
              <>
                <ul className="mt-2 space-y-1.5 text-sm leading-snug text-ink/85">
                  {summary.points.map((p, i) => (
                    <li key={i} className="flex gap-2">
                      <span aria-hidden className="text-navy/40">•</span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-navy/50">{summary.live ? "Summed up from your conversation so far." : "The points made so far, in their own words."}</p>
                  <button
                    type="button"
                    onClick={() => {
                      addNote(idea.id, { text: summaryNote(summary.points), kind: "summary", from: `${persona.name} · quick summary` });
                      setKept(true);
                    }}
                    disabled={kept}
                    className="btn-primary !px-3 !py-1.5 text-xs"
                  >
                    {kept ? "✓ In my notes" : "📝 Add to my notes"}
                  </button>
                </div>
              </>
            )
          )}
        </div>
      )}
    </>
  );
}
