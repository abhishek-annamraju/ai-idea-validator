/**
 * "Why this investigator?": a scripted, side-by-side story. The same idea goes
 * to a regular AI chat (fast: more and more questions, until it's too much)
 * and to the investigation (slow: one perspective at a time, each changing
 * the question). Everything here is illustrative demo content, not research.
 *
 * The timeline is pure: `leftAt(t)` and `rightAt(t)` say what's on screen at
 * second `t`, so the page only has to run a clock.
 */

export const IDEA = "I have an idea. I am looking to create a parental assistance and therapy app.";
export const ILLUSTRATIVE = "Illustrative demo · scripted for this comparison, not real research";

// ——— Left: a regular AI chat ————————————————————————————————————————————

export const LEFT = {
  title: "Regular AI Chat",
  subtitle: "One conversation. Endless directions.",
  reply: "That's an interesting idea! Let's explore it. Here are some questions to consider:",
  questions: [
    "Who is the target audience?",
    "What age are the children?",
    "Is this for parents or children?",
    "What specific problem are you solving?",
    "Is this therapy or wellness?",
    "Will it use AI?",
    "Will you have therapists?",
    "How will you validate the idea?",
    "Who are your competitors?",
    "What's your business model?",
    "Will it be B2C or B2B?",
    "How will you acquire customers?",
    "How will you handle privacy?",
    "What about child safety?",
    "What regulations apply?",
    "What features will you build?",
    "How will you personalise recommendations?",
    "What will your pricing be?",
    "What countries will you launch in?",
    "How will you measure outcomes?",
  ],
  /** The "100 things to consider" list (the first few of each column are shown; the rest is implied). */
  things: [
    "Market size", "Target segments", "User personas", "Core features", "Nice-to-have features", "Monetisation model", "Competitor analysis", "Differentiation strategy", "Technology stack", "AI/ML opportunities",
    "Content strategy", "Therapist network", "Onboarding flow", "Retention loops", "Community features", "Notifications", "Referral program", "Brand identity", "App store optimisation", "Localisation",
    "Data privacy", "Clinical validation", "Content moderation", "Partnership opportunities", "Customer acquisition", "Pricing strategy", "Trial vs subscription", "User retention", "Risks and challenges", "Scaling plan",
  ],
  branches: ["MARKET", "CUSTOMERS", "FEATURES", "AI", "THERAPY", "COMPETITORS", "PRICING", "BUSINESS MODEL", "GTM", "REGULATION", "PRIVACY", "SAFETY", "TECHNOLOGY", "CONTENT", "RETENTION", "PARTNERSHIPS", "EXPANSION", "HIRING"],
  books: ["Features", "Competitors", "Technology", "Regulations", "Go to Market", "Business Model", "User Research"],
  stickies: ["SO MANY QUESTIONS!", "WHERE DO I START?", "THIS IS OVERWHELMING…", "TOO MANY IDEAS…", "WHICH ONE MATTERS?", "CONFLICTING ADVICE…", "ARE THESE EVEN THE RIGHT QUESTIONS?", "I'M EVEN MORE CONFUSED…"],
  end: ["Overwhelmed in 10 minutes.", "Or hours later, still confused."],
} as const;

// ——— Right: the investigation ——————————————————————————————————————————

export interface Stage {
  key: string;
  /** Cast ids (existing sprites). */
  people: string[];
  name: string;
  /** Who they are, in one word. */
  role: string;
  /** One short line: what they'll help you figure out, or question you on. */
  line: string;
  /** "We'll discuss…" or "I'll discuss…" */
  voice: "We" | "I";
  /** What they'll discuss with you. */
  tags: [string, string, string];
  /** The idea, as it reads after this perspective. */
  evolution: string;
  /** A line on the plan checklist, ticked when this stage finishes. */
  plan: string;
  /** Their lens, lit in the strip when they arrive. */
  lens: { icon: string; label: string };
  /** Short label for the trail. */
  trail: string;
  /** The ideal time to spend with them, in minutes. */
  minutes: [number, number];
  /** That time is per person (the customers). */
  each?: boolean;
  /** What you'll do in that time ("In 45–60 min, …"). */
  promise: string;
}

export const RIGHT = {
  title: "Entrepreneurial Investigator",
  subtitle: "One idea. Multiple perspectives. A clearer direction.",
  opener: "Let's investigate it.",
  original: "Parental assistance + therapy app",
  lensesTitle: "Different lenses. A stronger idea.",
  end: ["A focused direction.", "With real perspectives."],
};

export const STAGES: Stage[] = [
  {
    key: "besties",
    people: ["kai", "maya"],
    name: "Kai & Maya",
    role: "Besties",
    line: "We'll help you figure out if this is a real problem, and if it can actually work.",
    voice: "We",
    tags: ["Real problem", "Everyday habits", "Feasibility"],
    evolution: "Parents need help with specific, recurring challenges.",
    plan: "Real problem named",
    lens: { icon: "💛", label: "Real problem" },
    trail: "Besties",
    minutes: [15, 20],
    promise: "we'll reality-check it with you",
  },
  {
    key: "remy",
    people: ["remy"],
    name: "Remy",
    role: "Mentor",
    line: "I'll question you on what you're really trying to change.",
    voice: "I",
    tags: ["Assumptions", "What must be true", "Second-order effects"],
    evolution: "The goal: parents feeling less alone in the hard moments.",
    plan: "Right problem framed",
    lens: { icon: "🧭", label: "Hidden assumptions" },
    trail: "Remy",
    minutes: [25, 30],
    promise: "I'll reframe it with you",
  },
  {
    key: "research",
    people: ["naya", "aarini", "vera"],
    name: "Naya, Aarini & Vera",
    role: "Researchers",
    line: "We'll help you find out what the world actually says.",
    voice: "We",
    tags: ["User signals", "Competitors", "Market reality"],
    evolution: "Different parent segments have very different problems.",
    plan: "Evidence gathered",
    lens: { icon: "🔬", label: "Market insights" },
    trail: "Research",
    minutes: [45, 60],
    promise: "we'll research it with you",
  },
  {
    key: "sme",
    people: ["iyer"],
    name: "Dr Iyer",
    role: "Expert",
    line: "I'll question you on how this really works in the real world.",
    voice: "I",
    tags: ["Real workflow", "Safety", "Where tech fits"],
    evolution: "Some needs are support; others need a professional.",
    plan: "Real-world constraints",
    lens: { icon: "🩺", label: "Clinical expertise" },
    trail: "Expert",
    minutes: [30, 45],
    promise: "I'll ground it in the real world",
  },
  {
    key: "customers",
    people: ["mira", "asha", "rohan"],
    name: "Mira, Asha & Rohan",
    role: "Customers",
    line: "We'll tell you honestly whether we'd use, try or buy it.",
    voice: "We",
    tags: ["Switching", "Early adoption", "Who pays"],
    evolution: "The strongest first use case is a narrower, recurring problem.",
    plan: "Customer reactions heard",
    lens: { icon: "👪", label: "Parent perspective" },
    trail: "Customers",
    minutes: [15, 20],
    each: true,
    promise: "we'll tell you if we'd buy it",
  },
  {
    key: "investors",
    people: ["arjun", "leela", "daniel", "clara"],
    name: "Arjun, Leela, Daniel & Clara",
    role: "Investors",
    line: "We'll question you on whether the business case holds together.",
    voice: "We",
    tags: ["Business model", "Go-to-market", "Unit economics"],
    evolution: "The model and distribution depend on which segment we choose.",
    plan: "Business case tested",
    lens: { icon: "📈", label: "Business viability" },
    trail: "Investors",
    minutes: [45, 60],
    promise: "we'll stress-test the business with you",
  },
  {
    key: "cofounders",
    people: ["arin", "nia"],
    name: "Arin & Nia",
    role: "Cofounders",
    line: "We'll help you figure out what it would take to build it.",
    voice: "We",
    tags: ["MVP", "Build plan", "Next experiment"],
    evolution: "A specific MVP, and a few things still to prove.",
    plan: "MVP & next experiment",
    lens: { icon: "🚀", label: "Next experiments" },
    trail: "Cofounders",
    minutes: [45, 60],
    promise: "we'll plan the build with you",
  },
];

export const FINAL = {
  from: RIGHT.original,
  thesis: "Expert-reviewed guidance for parents of toddlers through one recurring challenge (bedtime battles), with a clear route to a professional when it's more than a rough patch.",
  understand: [
    "The pain is in specific, recurring moments, not a lack of information.",
    "Parent segments have very different problems: start with one.",
    "Some needs are support; some need a professional. The product must know the difference.",
    "Who pays (parents, employers, clinics) changes the whole model.",
  ],
  unknowns: ["Will parents come back after the first hard week?", "Will a clinician-reviewed service scale economically?", "Which channel reaches parents of toddlers cheaply?"],
  next: "A two-week concierge pilot: 15 parents of toddlers get bedtime guidance by chat, reviewed by a child psychologist. Do they come back?",
  compare: {
    left: ["100+ questions", "Overwhelmed in 10 min, or hours of confusion", "Many directions", "No prioritisation", "Lots of information", "You still have to figure out what matters"],
    right: ["Multiple perspectives", "4–6 focused hours, well spent", "Evidence", "Refined questions", "Contradictions", "An evolving thesis", "Clear unknowns", "A concrete next experiment"],
  },
  line: ["Regular AI gives you more answers.", "Entrepreneurial Investigator helps you figure out which questions actually matter."],
  alt: "From information overload → to investigation.",
};

// ——— The comparison (where the video ends) —————————————————————————————————

export interface Difference {
  key: "context" | "questions" | "synthesis" | "structure" | "perspectives" | "focus" | "challenge" | "behavior";
  label: string;
  general: string;
  investigator: string;
}

/** In priority order: the first is the most fundamental. */
export const DIFFERENCES: Difference[] = [
  { key: "context", label: "Context", general: "Isolated conversations", investigator: "Accumulated context" },
  { key: "questions", label: "Questions", general: "Answers your questions", investigator: "Finds the questions you should ask" },
  { key: "synthesis", label: "Synthesis", general: "You connect the dots", investigator: "AI connects the perspectives" },
  { key: "structure", label: "Structure", general: "A pile of conversations", investigator: "Structured understanding" },
  { key: "perspectives", label: "Perspectives", general: "Random perspectives", investigator: "Structured perspectives" },
  { key: "focus", label: "Focus", general: "You drive the AI", investigator: "You focus on the idea" },
  { key: "challenge", label: "Challenge", general: "Confirmation", investigator: "Useful challenge" },
  { key: "behavior", label: "Behavior", general: "AI tries to please", investigator: "AI follows its role" },
];

export const COMPARE_HEAD = {
  general: { title: "Regular AI chat", line: "You ask, prompt and piece it together, one conversation at a time." },
  investigator: { title: "Entrepreneurial Investigator", line: "Multiple perspectives, connected into one investigation that builds understanding." },
};

/** "45–60 min", or "15–20 min each". */
export const timeLabel = (s: Stage) => `${s.minutes[0]}–${s.minutes[1]} min${s.each ? " each" : ""}`;
/** All of it, end to end (the customers count once per person). */
export const TOTAL = STAGES.reduce(
  (acc, s) => {
    const k = s.each ? s.people.length : 1;
    return [acc[0] + s.minutes[0] * k, acc[1] + s.minutes[1] * k] as [number, number];
  },
  [0, 0] as [number, number],
);
export const TOTAL_LABEL = `About ${Math.floor(TOTAL[0] / 60)}–${Math.ceil(TOTAL[1] / 60)} hours`;

// ——— Timeline ——————————————————————————————————————————————————————————

/** The left plays first, and fast. */
/** Streaming speeds (words per second at 1x): readable, not rushed. */
export const TYPING = { user: 4, persona: 3.5 };
const wordsOf = (line: string) => line.split(/\s+/).length;
export const IDEA_WORDS = wordsOf(IDEA);
/** How many words of a line are showing, `from` seconds on. */
const streamed = (t: number, from: number, total: number, wps: number) => Math.max(0, Math.min(total, Math.ceil((t - from) * wps)));
/** How long your idea takes to type out. */
const IDEA_TYPE = IDEA_WORDS / TYPING.user;

/** The left plays first, and fast (once you've typed your idea). */
export const LEFT_T = {
  user: 1,
  reply: 1 + IDEA_TYPE + 0.6,
  firstQuestion: 2 + IDEA_TYPE + 0.6,
  things: 8 + IDEA_TYPE,
  thingsEnd: 14 + IDEA_TYPE,
  books: 7 + IDEA_TYPE,
  bookEvery: 0.8,
  branches: 8 + IDEA_TYPE,
  branchEvery: 0.35,
  stickies: 8 + IDEA_TYPE,
  stickyEvery: 0.55,
  end: 0,
};
/** The verdict lands just after the pile-up finishes: no pause, it keeps rolling. */
LEFT_T.end =
  Math.max(
    LEFT_T.stickies + (LEFT.stickies.length - 1) * LEFT_T.stickyEvery,
    LEFT_T.thingsEnd,
    LEFT_T.branches + (LEFT.branches.length - 1) * LEFT_T.branchEvery,
    LEFT_T.books + (LEFT.books.length - 1) * LEFT_T.bookEvery,
  ) + 1.2;

/** How many of the "100 things" list lines there are to reveal. */
export const THINGS_LINES = 10;

/** When each question appears: the gaps shrink (1 s → 0.22 s), so it speeds up. */
export const QUESTION_TIMES: number[] = (() => {
  const out: number[] = [];
  let t = LEFT_T.firstQuestion;
  for (let i = 0; i < LEFT.questions.length; i++) {
    out.push(t);
    t += Math.max(0.22, 1 * 0.75 ** i);
  }
  return out;
})();

/** Then the right, once the left is done, and slower: one perspective at a time. */
const START = LEFT_T.end + 1.5;
/** Inside a stage (seconds from its start). */
export const STAGE_T = { people: 0, name: 0.8, line: 1.8, wordsPerSecond: TYPING.persona, tagEvery: 0.6, time: 0.3, hold: 2.8 };
/** When the line has finished streaming (and "We'll discuss" appears). */
export const lineDoneAt = (s: Stage) => STAGE_T.line + wordsOf(s.line) / STAGE_T.wordsPerSecond;
/** When a perspective has landed (all its tags up): the idea moves on. */
export const landedAt = (s: Stage) => lineDoneAt(s) + 0.4 + s.tags.length * STAGE_T.tagEvery;
/** When their ideal time shows (filling the pause before the next one). */
export const timeAt = (s: Stage) => landedAt(s) + STAGE_T.time;
/** The first few play in full (up to the researchers); the rest flash by: "…and many more perspectives". */
export const FULL_STAGES = 3;
/** Seconds each of the rest is on screen. */
export const QUICK_STAGE = 1.1;
export const isQuick = (s: Stage) => STAGES.indexOf(s) >= FULL_STAGES;
/** How long a stage lasts: until you've had a moment with their time (or a flash, for the rest). */
export const stageLength = (s: Stage) => (isQuick(s) ? QUICK_STAGE : timeAt(s) + STAGE_T.hold);

export const RIGHT_T = { start: START, user: START + 0.5, opener: START + 1 + IDEA_TYPE, stages: START + 3.5 + IDEA_TYPE, final: 0, done: 0 };
/** When each stage starts. */
export const STAGE_STARTS: number[] = STAGES.reduce<number[]>((out, s, i) => [...out, i ? out[i - 1] + stageLength(STAGES[i - 1]) : RIGHT_T.stages], []);
RIGHT_T.final = STAGE_STARTS[STAGES.length - 1] + stageLength(STAGES[STAGES.length - 1]);
/** No summary at the end of the right side: straight to the comparison. */
RIGHT_T.done = RIGHT_T.final + 0.6;
/** The comparison: the eight differences, one at a time, then the point. */
export const COMPARE_T = (() => {
  const start = RIGHT_T.done;
  const each = 2.2;
  const rows = DIFFERENCES.map((_, i) => start + 0.9 + i * each);
  const line = rows[rows.length - 1] + each;
  return { start, each, rows, line, cta: line + 1.2 };
})();
export const DURATION = COMPARE_T.cta + 3;

/** The pace the page opens at. */
export const DEFAULT_SPEED = 1;
/** What "1×" actually plays at: the timeline is written a little fast, so 1× is 0.75 of it. */
export const BASE_RATE = 0.75;
/** How long it runs at 1×, in real seconds. */
export const RUN_SECONDS = Math.round(DURATION / BASE_RATE);

export interface CompareFrame {
  show: boolean;
  /** How many of the eight rows are showing. */
  rows: number;
  line: boolean;
  cta: boolean;
}

export function compareAt(t: number): CompareFrame {
  const C = COMPARE_T;
  return { show: t >= C.start, rows: C.rows.filter((x) => x <= t).length, line: t >= C.line, cta: t >= C.cta };
}

export interface LeftFrame {
  user: boolean;
  /** Your idea, typing itself out. */
  userWords: number;
  reply: boolean;
  questions: number;
  /** The "100 things" card is up. */
  things: boolean;
  /** How many of its lines are showing. */
  thingsShown: number;
  books: number;
  branches: number;
  stickies: number;
  /** The overwhelmed "?" scribbles around your head. */
  scribbles: number;
  face: "explain" | "think" | "whoa" | "unconvinced";
  /** The clock: minutes into the chat (0 → 10 while it piles up). */
  minutes: number;
  /** …and then, hours later. */
  hoursLater: boolean;
  end: boolean;
  /** The other side has the floor now. */
  dim: boolean;
}

export function leftAt(t: number): LeftFrame {
  const count = (start: number, every: number, max: number) => (t < start ? 0 : Math.min(max, 1 + Math.floor((t - start) / every)));
  const thingsShown = t < LEFT_T.things ? 0 : Math.min(THINGS_LINES, 1 + Math.floor(((t - LEFT_T.things) / (LEFT_T.thingsEnd - LEFT_T.things)) * THINGS_LINES));
  const stickies = count(LEFT_T.stickies, LEFT_T.stickyEvery, LEFT.stickies.length);
  return {
    user: t >= LEFT_T.user,
    userWords: streamed(t, LEFT_T.user, IDEA_WORDS, TYPING.user),
    reply: t >= LEFT_T.reply,
    questions: QUESTION_TIMES.filter((q) => q <= t).length,
    things: t >= LEFT_T.things,
    thingsShown,
    books: count(LEFT_T.books, LEFT_T.bookEvery, LEFT.books.length),
    branches: count(LEFT_T.branches, LEFT_T.branchEvery, LEFT.branches.length),
    stickies,
    scribbles: Math.min(9, Math.max(0, Math.floor((t - 5) / 3.5))),
    face: t < 4 ? "explain" : t < 10 ? "think" : t < 20 ? "whoa" : "unconvinced",
    minutes: Math.max(0, Math.min(10, Math.floor(((t - LEFT_T.user) / (LEFT_T.end - LEFT_T.user)) * 10))),
    hoursLater: t >= LEFT_T.end,
    end: t >= LEFT_T.end,
    dim: t >= RIGHT_T.start,
  };
}

export interface RightFrame {
  /** Before the left has finished: waiting its turn. */
  waiting: boolean;
  user: boolean;
  userWords: number;
  opener: boolean;
  /** The stage on stage (-1 before the first, STAGES.length once they've all been). */
  stage: number;
  /** Seconds into the current stage. */
  local: number;
  name: boolean;
  line: boolean;
  /** How many words of the line are showing (it streams in). */
  words: number;
  /** "We'll discuss" is up. */
  discuss: boolean;
  tags: number;
  /** All the tags are up: this perspective has landed. */
  landed: boolean;
  /** Their ideal time is showing. */
  time: boolean;
  /** Past the researchers: the rest flash by, "…and many more perspectives". */
  quick: boolean;
  /** Stages that have finished (in the trail, ticked on the plan). */
  done: number;
  /** Lenses lit so far. */
  lenses: number;
  /** The idea as it reads now (-1 = the original). */
  evolution: number;
  /** The "from a broad idea → clearer concept → plan" band, saved for the end. */
  band: boolean;
  /** The subtitle, saved for the end. */
  subtitle: boolean;
  final: boolean;
  finished: boolean;
}

export function rightAt(t: number): RightFrame {
  const stage = t < RIGHT_T.stages ? -1 : t >= RIGHT_T.final ? STAGES.length : STAGE_STARTS.filter((x) => x <= t).length - 1;
  const inStage = stage >= 0 && stage < STAGES.length;
  const local = inStage ? t - STAGE_STARTS[stage] : 0;
  const s0 = inStage ? STAGES[stage] : undefined;
  const quick = Boolean(s0 && isQuick(s0));
  // A quick one is just faces, name and persona: no line to stream, no tags.
  const s = quick ? undefined : s0;
  const landed = quick ? local >= 0.5 : Boolean(s && local >= landedAt(s));
  const tagsFrom = s ? lineDoneAt(s) + 0.4 : 0;
  const done = stage < 0 ? 0 : inStage ? stage : STAGES.length;
  return {
    waiting: t < RIGHT_T.start,
    user: t >= RIGHT_T.user,
    userWords: streamed(t, RIGHT_T.user, IDEA_WORDS, TYPING.user),
    opener: t >= RIGHT_T.opener,
    stage,
    local,
    name: inStage && local >= (quick ? 0.1 : STAGE_T.name),
    line: Boolean(s) && local >= STAGE_T.line,
    words: s ? streamed(local, STAGE_T.line, wordsOf(s.line), STAGE_T.wordsPerSecond) : 0,
    discuss: Boolean(s) && local >= (s ? lineDoneAt(s) : 0),
    tags: s ? Math.max(0, Math.min(s.tags.length, Math.floor((local - tagsFrom) / STAGE_T.tagEvery) + 1)) : 0,
    landed,
    time: Boolean(s && local >= timeAt(s)),
    quick,
    done,
    lenses: stage < 0 ? 0 : Math.min(STAGES.length, stage + 1),
    evolution: landed ? stage : done - 1,
    band: false,
    subtitle: false,
    final: t >= RIGHT_T.final,
    finished: t >= RIGHT_T.done,
  };
}
