/**
 * Rough list prices (US$ per million tokens), for an *estimate* of what usage
 * cost. Cache reads bill at 0.1× input, cache writes at 1.25× input; web
 * search at $10 per 1,000 searches. Unknown models (and OpenAI transcription)
 * get no estimate rather than a wrong one.
 */

const PER_MTOK: [RegExp, number, number][] = [
  [/^claude-(fable|mythos)-5/, 10, 50],
  [/^claude-opus-5-5/, 4, 20],
  [/^claude-opus-5/, 5, 25],
  [/^claude-opus-4-[5-9]/, 5, 25],
  [/^claude-sonnet-5/, 2, 10],
  [/^claude-sonnet-4/, 3, 15],
  [/^claude-haiku-4-5/, 1, 5],
];

export const WEB_SEARCH_USD = 10 / 1000;

export interface Counts {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  webSearches: number;
}

/** Estimated US$, or null when the model's price isn't known. */
export function estimateCost(model: string, c: Counts): number | null {
  const p = PER_MTOK.find(([re]) => re.test(model));
  if (!p) return null;
  const [, input, output] = p;
  return (
    (c.inputTokens * input + c.outputTokens * output + c.cacheReadTokens * input * 0.1 + c.cacheWriteTokens * input * 1.25) / 1_000_000 +
    c.webSearches * WEB_SEARCH_USD
  );
}
