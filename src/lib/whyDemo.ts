/**
 * "Why this investigator?": why use this instead of a general AI with personas
 * you make up yourself. Not "our AI is smarter": the difference is the
 * investigation system (accumulated context, structured perspectives,
 * synthesis, challenge, and the loop that ties them together).
 *
 * The timeline is pure: `leftAt(t)`, `rightAt(t)` and `compareAt(t)` say what's
 * on screen at second `t` (at 1×), so the page only has to run a clock.
 */

export const IDEA = "I have an idea. I am looking to create a parental assistance and therapy app.";
export const ILLUSTRATIVE = "Illustrative demo · scripted for this comparison";

// ——— Left: a general AI, with personas you make up yourself ——————————————

export const LEFT = {
  title: "General AI + Personas",
  subtitle: "You prompt every perspective yourself.",
  /** The seven you think of: each is a prompt, a new chat and a sticky note. */
  personas: [
    { note: "Customer", prompt: "Act as a customer." },
    { note: "Founder", prompt: "Now be a founder." },
    { note: "Expert", prompt: "Act as a domain expert." },
    { note: "Competitor", prompt: "Pretend you're a competitor." },
    { note: "Investor", prompt: "Now an investor." },
    { note: "Operator", prompt: "Act as an operator." },
    { note: "Researcher", prompt: "Be a researcher." },
  ],
  /** …and the ones you'd never get round to. */
  more: ["Regulator", "Supplier", "Partner", "End user", "Buyer", "Analyst", "Designer", "Lawyer", "Sales lead", "Critic", "Engineer", "Mentor"],
  manyMore: "…and many more perspectives",
  loop: ["Prompt", "Conversation", "Prompt", "Conversation", "You synthesize"],
  end: ["Many perspectives.", "You connect the dots."],
} as const;

// ——— Right: the investigation ——————————————————————————————————————————

export const RIGHT = {
  title: "Entrepreneurial Investigator",
  subtitle: "Structured perspectives, one evolving understanding.",
  opener: "Let's investigate it.",
  /** The key perspectives, in order (cast ids with existing sprites). */
  key: [
    { id: "mira", role: "Customer" },
    { id: "iyer", role: "Expert" },
    { id: "aarini", role: "Competitor" },
    { id: "arjun", role: "Investor" },
    { id: "naya", role: "Researcher" },
  ],
  /** Then everyone else, fast. */
  more: ["kai", "maya", "remy", "vera", "asha", "rohan", "leela", "daniel", "clara", "arin", "nia"],
  manyMore: "…and many more perspectives",
  understanding: "Structured understanding",
  model: ["Idea", "Customer", "Problem", "Needs", "Current reality", "Solution", "Evidence", "Assumptions", "Unknowns"],
  loop: ["Idea", "Investigate", "Accumulate", "Connect", "Challenge", "Structure", "Identify gaps", "Investigate again"],
  end: "Many perspectives → one evolving understanding.",
} as const;

// ——— The difference ——————————————————————————————————————————————————

export interface Difference {
  general: string;
  investigator: string;
  /** One short sentence each: readable in 2–3 seconds. */
  generalLine: string;
  investigatorLine: string;
}

/** In priority order: the first is the most fundamental. */
export const DIFFERENCES: Difference[] = [
  {
    general: "Isolated conversations",
    investigator: "Accumulated context",
    generalLine: "Each chat starts over; you re-explain the idea.",
    investigatorLine: "Every investigation builds on everything learned before.",
  },
  {
    general: "Answers your questions",
    investigator: "Finds the questions to ask",
    generalLine: "You decide what to ask next.",
    investigatorLine: "It spots gaps and weak assumptions, then points to what's next.",
  },
  {
    general: "You connect the dots",
    investigator: "Perspectives get connected",
    generalLine: "You work out what all the answers mean together.",
    investigatorLine: "Patterns, contradictions and shared needs surface across them.",
  },
  {
    general: "A pile of conversations",
    investigator: "Structured understanding",
    generalLine: "You're left with transcripts to synthesise.",
    investigatorLine: "Conversations become one evolving model of the idea.",
  },
  {
    general: "Random perspectives",
    investigator: "Structured perspectives",
    generalLine: "“Act as a customer.” “Now an investor.” Improvised each time.",
    investigatorLine: "Each perspective has a defined purpose in the investigation.",
  },
  {
    general: "You drive the AI",
    investigator: "You focus on the idea",
    generalLine: "You manage roles, prompts, tone and context.",
    investigatorLine: "The framework handles the AI; you refine the idea.",
  },
  {
    general: "Easy confirmation",
    investigator: "Useful challenge",
    generalLine: "Frame it positively and it tends to agree.",
    investigatorLine: "Built to surface counter-evidence and weak assumptions.",
  },
  {
    general: "Tries to please",
    investigator: "Follows its role",
    generalLine: "It adapts to whatever direction you give it.",
    investigatorLine: "Each investigator stays in role, even when you won't like it.",
  },
];

export const FINAL = {
  line: ["General AI gives you perspectives.", "Investigator turns them into understanding."],
  sub: ["You don't need to become a prompt engineer.", "You just need to keep refining your idea."],
  positioning: "You could recreate pieces of this with a general AI. Investigator makes the whole process one purpose-built system.",
};

// ——— Timeline (seconds at 1×) ————————————————————————————————————————————

const wordsOf = (line: string) => line.split(/\s+/).length;
export const IDEA_WORDS = wordsOf(IDEA);
/** Your idea types itself out, briskly. */
const TYPE_WPS = 6;
const streamed = (t: number, from: number, total: number) => Math.max(0, Math.min(total, Math.ceil((t - from) * TYPE_WPS)));
const IDEA_TYPE = IDEA_WORDS / TYPE_WPS;

/** Gaps that shrink, so it speeds up. */
function accelerating(start: number, n: number, first: number, ratio: number, floor: number): number[] {
  const out: number[] = [];
  let t = start;
  for (let i = 0; i < n; i++) {
    out.push(t);
    t += Math.max(floor, first * ratio ** i);
  }
  return out;
}

export const LEFT_T = (() => {
  const user = 0.4;
  const personas = accelerating(user + IDEA_TYPE + 0.4, LEFT.personas.length, 1.1, 0.8, 0.3);
  const lastPersona = personas[personas.length - 1];
  const more = accelerating(lastPersona + 0.45, LEFT.more.length, 0.14, 1, 0.14);
  const manyMore = more[more.length - 1] + 0.35;
  const loop = manyMore + 1.1;
  const loopEvery = 0.35;
  const end = loop + LEFT.loop.length * loopEvery + 0.3;
  return { user, personas, more, manyMore, loop, loopEvery, end };
})();

export const RIGHT_T = (() => {
  const start = LEFT_T.end + 1.2;
  const user = start + 0.3;
  const opener = user + IDEA_TYPE + 0.3;
  const key = accelerating(opener + 0.7, RIGHT.key.length, 1.05, 0.9, 0.5);
  const more = accelerating(key[key.length - 1] + 0.8, RIGHT.more.length, 0.13, 1, 0.13);
  const manyMore = more[more.length - 1] + 0.35;
  const understanding = manyMore + 1.1;
  const modelEvery = 0.25;
  const loop = understanding + 0.4 + RIGHT.model.length * modelEvery + 0.3;
  const loopEvery = 0.3;
  const end = loop + RIGHT.loop.length * loopEvery + 0.3;
  return { start, user, opener, key, more, manyMore, understanding, modelEvery, loop, loopEvery, end };
})();

/** The comparison takes over once both sides have played. */
export const COMPARE_T = (() => {
  const start = RIGHT_T.end + 1.4;
  const first = start + 1;
  const each = 3.6;
  const rows = DIFFERENCES.map((_, i) => first + i * each);
  const final = rows[rows.length - 1] + each + 0.3;
  return { start, rows, each, final, sub: final + 1.2, cta: final + 2.2 };
})();
/** Inside a row (seconds from its start): the general side, the arrow, the investigator side, the two lines. */
export const ROW_T = { arrow: 0.45, investigator: 0.85, lines: 1.25 };

export const DURATION = COMPARE_T.cta + 1.5;
/** The pace the page opens at. */
export const DEFAULT_SPEED = 1;

// ——— Frames —————————————————————————————————————————————————————————————

const count = (t: number, times: readonly number[]) => times.filter((x) => x <= t).length;

export interface LeftFrame {
  user: boolean;
  userWords: number;
  /** How many of the seven prompts (tabs, notes) have landed. */
  personas: number;
  /** How many of the "and the rest" notes have landed. */
  more: number;
  manyMore: boolean;
  /** How much of "Prompt → Conversation → … → You synthesize" is showing. */
  loop: number;
  face: "explain" | "think" | "whoa" | "unconvinced";
  end: boolean;
  /** The other side has the floor now. */
  dim: boolean;
}

export function leftAt(t: number): LeftFrame {
  const L = LEFT_T;
  const personas = count(t, L.personas);
  return {
    user: t >= L.user,
    userWords: streamed(t, L.user, IDEA_WORDS),
    personas,
    more: count(t, L.more),
    manyMore: t >= L.manyMore,
    loop: t < L.loop ? 0 : Math.min(LEFT.loop.length, 1 + Math.floor((t - L.loop) / L.loopEvery)),
    face: personas < 2 ? "explain" : personas < 6 ? "think" : t < L.manyMore ? "whoa" : "unconvinced",
    end: t >= L.end,
    dim: t >= RIGHT_T.start,
  };
}

export interface RightFrame {
  /** Before the left has finished: waiting its turn. */
  waiting: boolean;
  user: boolean;
  userWords: number;
  opener: boolean;
  /** Key perspectives in the chain so far. */
  key: number;
  /** Everyone else, arriving fast. */
  more: number;
  manyMore: boolean;
  /** The perspectives have become one structured understanding. */
  understanding: boolean;
  /** How many parts of the model are lit. */
  model: number;
  loop: number;
  end: boolean;
  /** The comparison has taken over. */
  dim: boolean;
}

export function rightAt(t: number): RightFrame {
  const R = RIGHT_T;
  return {
    waiting: t < R.start,
    user: t >= R.user,
    userWords: streamed(t, R.user, IDEA_WORDS),
    opener: t >= R.opener,
    key: count(t, R.key),
    more: count(t, R.more),
    manyMore: t >= R.manyMore,
    understanding: t >= R.understanding,
    model: t < R.understanding + 0.4 ? 0 : Math.min(RIGHT.model.length, 1 + Math.floor((t - R.understanding - 0.4) / R.modelEvery)),
    loop: t < R.loop ? 0 : Math.min(RIGHT.loop.length, 1 + Math.floor((t - R.loop) / R.loopEvery)),
    end: t >= R.end,
    dim: t >= COMPARE_T.start,
  };
}

export interface CompareFrame {
  show: boolean;
  /** The difference being revealed (-1 before the first, then 0…7; stays on the last). */
  row: number;
  /** Seconds into it. */
  local: number;
  arrow: boolean;
  investigator: boolean;
  lines: boolean;
  final: boolean;
  sub: boolean;
  cta: boolean;
}

export function compareAt(t: number): CompareFrame {
  const C = COMPARE_T;
  const row = count(t, C.rows) - 1;
  const local = row >= 0 ? t - C.rows[row] : 0;
  const final = t >= C.final;
  return {
    show: t >= C.start,
    row,
    local,
    arrow: final || (row >= 0 && local >= ROW_T.arrow),
    investigator: final || (row >= 0 && local >= ROW_T.investigator),
    lines: !final && row >= 0 && local >= ROW_T.lines,
    final,
    sub: t >= C.sub,
    cta: t >= C.cta,
  };
}
