/**
 * Grounding: the last line of defence against hallucination in research. The
 * model is told not to invent anything; this checks it didn't.
 *
 * - A sourced finding must carry a verbatim excerpt from what a cited source
 *   actually said, and every number in the finding must appear in that excerpt.
 * - Anything the triplets *say* (meeting, answers, asides) can't introduce a
 *   number or a link that isn't already in what they know.
 * Failing a check never gets "fixed" by guessing: the claim loses its source
 * (and the Director then drops it if it can't stand without one), or the line
 * isn't said.
 */

export function normalize(t: string): string {
  return t
    .toLowerCase()
    .replace(/[‘’“”"'`]/g, "")
    .replace(/[^a-z0-9%$€£.,\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Is this excerpt really in one of these texts (verbatim, give or take punctuation and case)? */
export function quoteSupported(quote: string | undefined, texts: string[]): boolean {
  const q = normalize(quote ?? "");
  if (q.length < 12) return false;
  return texts.some((t) => normalize(t).includes(q));
}

const NUMBER = /\d[\d,]*(?:\.\d+)?\s*%?/g;

/** The numbers a text states (normalised, e.g. "1,200" → "1200"). */
export function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((n) => n.replace(/[,\s]/g, "")).filter((n) => n.replace("%", "").length > 0);
}

/** Numbers in `text` that don't appear anywhere in `corpus`. */
export function unsupportedNumbers(text: string, corpus: string): string[] {
  const known = new Set(numbersIn(corpus));
  return numbersIn(text).filter((n) => !known.has(n) && !known.has(n.replace("%", "")));
}

const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|io|ai|co|org|net|app|dev)\b/gi;

/** Links or domains in `text` that aren't in `corpus`. */
export function unsupportedLinks(text: string, corpus: string): string[] {
  const c = corpus.toLowerCase();
  return (text.match(LINK) ?? []).filter((l) => !c.includes(l.toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "")));
}

/** Can this line be said, given everything the team actually knows? */
export function lineIsGrounded(text: string, corpus: string): boolean {
  return unsupportedNumbers(text, corpus).length === 0 && unsupportedLinks(text, corpus).length === 0;
}
