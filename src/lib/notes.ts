/**
 * Notes: what you keep from the investigation (a passage you highlighted, a
 * quick summary a persona gave you mid-conversation). Pure helpers; the
 * store keeps the notes on the idea.
 */

export interface SummaryLine {
  /** Who said it: a name, or "You". */
  speaker: string;
  text: string;
}

/** The part of a conversation a quick summary reads (the most recent stretch). */
export const SUMMARY_LINES = 40;

const firstSentence = (t: string) => {
  const s = t.replace(/\s+/g, " ").replace(/\*\*/g, "").trim();
  const m = s.match(/^.{12,220}?[.!?](\s|$)/);
  return (m ? m[0] : s.slice(0, 200)).trim();
};

/**
 * Offline (or when the model is unavailable): the points actually made, in
 * the people's own words: the first sentence of their most substantial lines,
 * most recent last. Nothing is invented.
 */
export function offlineSummary(lines: SummaryLine[], max = 4): string[] {
  // Hellos before you've said anything aren't points.
  const first = lines.findIndex((l) => l.speaker === "You");
  const theirs = lines.slice(Math.max(0, first)).filter((l) => l.speaker !== "You" && l.text.trim().length >= 25);
  const picked = theirs.slice(-max * 2).filter((_, i, all) => i >= all.length - max);
  const out: string[] = [];
  for (const l of picked) {
    const point = `${l.speaker}: ${firstSentence(l.text)}`;
    if (!out.some((p) => p === point)) out.push(point);
  }
  return out;
}

/** A summary as note text: one bullet per point. */
export function summaryNote(points: string[]): string {
  return points.map((p) => `• ${p}`).join("\n");
}

/** Clean up a highlighted passage before keeping it. */
export function cleanHighlight(text: string): string {
  return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
