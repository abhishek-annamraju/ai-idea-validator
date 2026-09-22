/**
 * The close-buddies cast: two friends you talk to at the same time, in a casual
 * group chat. Each line they say carries a facial expression, drawn from one
 * shared vocabulary so the model (or the offline engine) can pick the right face
 * for the moment.
 */

export interface CastMember {
  id: string;
  name: string;
  /** Short personality sketch used in prompts and the UI. */
  vibe: string;
  /** Accent token for their name label and bubble tint. */
  token: string;
}

export const BUDDY_CAST: CastMember[] = [
  {
    id: "kai",
    name: "Kai",
    vibe:
      "the hype-man: big energy, quick jokes, loves a wild what-if, a little sarcastic, gets carried away and knows it",
    token: "indigo",
  },
  {
    id: "maya",
    name: "Maya",
    vibe:
      "the grounded one: warm, dry wit, notices the thing everyone skipped, asks the real question, teases Kai when he gets carried away",
    token: "terracotta",
  },
];

export const CAST_BY_ID: Record<string, CastMember> = Object.fromEntries(
  BUDDY_CAST.map((c) => [c.id, c]),
);

/** Expression vocabulary, with guidance on WHEN each face fits. */
export const EXPRESSIONS = {
  wave: "saying hi or bye",
  grin: "happy, playful, pleased",
  laugh: "something is genuinely funny",
  cheer: "excited, rooting for you, 'let's go'",
  think: "pondering, weighing something up",
  idea: "an 'ooh, what if…' moment",
  point: "'exactly!' / 'you got it' / calling something out",
  confused: "lost or unsure what you mean",
  surprised: "'wait, what?' — genuinely didn't expect that",
  thumbsup: "agreeing, approving",
  smug: "'told you so', confident teasing, a gentle roast",
  sideeye: "skeptical, 'hmm… really?', sarcasm",
  awkward: "sheepish, caught out, conceding a point",
  nerd: "getting analytical, 'actually…', taking notes",
  laptop: "looking something up, getting practical",
  dreamy: "listening warmly, 'aww', imagining it",
  cool: "unbothered confidence, 'easy'",
  chill: "relaxed, vibing, low-stakes",
  sip: "calmly listening, letting you talk",
  sleepy: "mock-bored, 'wake me when it gets interesting' (sarcasm only)",
} as const;

export type Expression = keyof typeof EXPRESSIONS;
export const EXPRESSION_NAMES = Object.keys(EXPRESSIONS) as Expression[];

export function isExpression(v: unknown): v is Expression {
  return typeof v === "string" && v in EXPRESSIONS;
}

export function buddySprite(speaker: string | undefined, emotion: string | undefined): string {
  const who = speaker && CAST_BY_ID[speaker] ? speaker : "kai";
  const face = isExpression(emotion) ? emotion : "grin";
  return `/buddies/${who}/${face}.webp`;
}

/** Best-effort face for a line when none (or an invalid one) was supplied. */
export function inferExpression(text: string): Expression {
  const t = text.toLowerCase();
  if (/(haha|lol|lmao|😂|🤣|😆)/.test(t)) return "laugh";
  if (/(wait,? what|whoa|no way|seriously\?|😮|😳|!\?)/.test(t)) return "surprised";
  if (/(what if|ooh|idea|💡|imagine)/.test(t)) return "idea";
  if (/(exactly|that's it|you got it|nailed)/.test(t)) return "point";
  if (/(hmm+|really\?|sure, jan|🙄|👀|suspicious)/.test(t)) return "sideeye";
  if (/(let'?s go|love it|yes!|🔥|🚀|🙌)/.test(t)) return "cheer";
  if (/(told you|obviously|😏)/.test(t)) return "smug";
  if (/(fair|okay okay|my bad|oops)/.test(t)) return "awkward";
  if (/(actually|technically|data|numbers)/.test(t)) return "nerd";
  if (/(yeah|agree|nice|👍|good point)/.test(t)) return "thumbsup";
  if (/\?\s*$/.test(t.trim())) return "think";
  return "grin";
}
