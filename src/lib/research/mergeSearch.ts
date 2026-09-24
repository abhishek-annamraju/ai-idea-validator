import type { SearchNotes } from "./live";
import { SIGNAL_SCAN, type SignalKey } from "./team";

/**
 * The signal scan asks six questions. One search covering all of them runs past
 * the server's time limit and skims, so each question that needs the web gets
 * its own search, all side by side, and their notes are merged here. ("Build
 * the first clue" has no search of its own: it's pieced together from the rest.)
 */
export const SIGNAL_SCAN_GROUPS: SignalKey[][] = SIGNAL_SCAN.questions.filter((q) => q.hunt).map((q) => [q.key]);

/** One search's result as the browser got it: the notes, or nothing if the request itself didn't come back. */
export type SearchPart = SearchNotes | null;

/**
 * Merge parallel searches: all their cited sources (one per URL, excerpts
 * combined), notes, queries and pages looked at. It only counts as failed if
 * none of them brought anything back.
 */
export function mergeSearchNotes(parts: SearchPart[]): SearchNotes | null {
  const got = parts.filter((p): p is SearchNotes => Boolean(p));
  if (!got.length) return null;
  const sources = new Map<string, { title: string; url: string; quotes: string[] }>();
  for (const p of got) {
    for (const s of p.sources) {
      const into = sources.get(s.url) ?? { title: s.title, url: s.url, quotes: [] };
      for (const q of s.quotes) if (!into.quotes.includes(q)) into.quotes.push(q);
      sources.set(s.url, into);
    }
  }
  const merged: SearchNotes = {
    notes: got.map((p) => p.notes.trim()).filter(Boolean).join("\n\n"),
    sources: [...sources.values()].slice(0, 30),
    queries: [...new Set(got.flatMap((p) => p.queries))],
    consulted: [...new Set(got.flatMap((p) => p.consulted))].filter((u) => !sources.has(u)).slice(0, 30),
  };
  const worked = got.some((p) => !p.failed || p.sources.length);
  const missing = parts.length - got.length;
  if (!worked) merged.failed = got.find((p) => p.failed)?.failed ?? "the web search didn't come back";
  else if (missing) merged.notes += `\n\n(${missing} of ${parts.length} parallel searches didn't come back.)`;
  return merged;
}
