/**
 * The claims a founder is most sure of, in their own words. Founders defend
 * their weak points instinctively, but stop examining the strong-sounding
 * parts: a claim carrying "obviously", "everyone" or "simply" is usually where
 * an unexamined assumption hides, far more than the parts they hedge on.
 */

/** Certainty words, weighted: the strongest tells score highest. */
const MARKERS: [RegExp, number][] = [
  [/\bobvious(ly)?\b/i, 3],
  [/\bevery(one|body)\b/i, 3],
  [/\bsimply\b/i, 3],
  [/\bno[- ]brainer\b/i, 3],
  [/\bof course\b/i, 2],
  [/\bclearly\b/i, 2],
  [/\b(always|never)\b/i, 2],
  [/\b(no one|nobody|no-one)\b/i, 2],
  [/\b(definitely|certainly|guaranteed|undoubtedly)\b/i, 2],
  [/\b(will|would) (love|use|pay|buy|switch)\b/i, 2],
  [/\b(easy|easily|trivial)\b/i, 1],
  [/\bjust\b/i, 1],
  [/\b(every|all)\b/i, 1],
];

/** Hedged sentences are already being examined: skip them. */
const HEDGE = /\b(maybe|might|perhaps|probably|not sure|i think|i guess|i wonder|possibly|unsure|could be|kind of|sort of)\b|\?\s*$/i;

export interface ConfidentClaim {
  claim: string;
  /** The certainty words it carries, as said. */
  words: string[];
  score: number;
}

const sentences = (t: string) =>
  t
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12 && s.length <= 320);

/** The founder's most certain claims across everything they've written, strongest first. */
export function confidentClaims(texts: string[], max = 4): ConfidentClaim[] {
  const out: ConfidentClaim[] = [];
  for (const t of texts) {
    for (const s of sentences(t)) {
      if (HEDGE.test(s)) continue;
      const words: string[] = [];
      let score = 0;
      for (const [re, w] of MARKERS) {
        const m = s.match(re);
        if (m) {
          words.push(m[0].toLowerCase());
          score += w;
        }
      }
      if (score >= 2 && !out.some((c) => c.claim === s)) out.push({ claim: s, words, score });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, max);
}
