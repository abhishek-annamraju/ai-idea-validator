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
  end: ["Information overload.", "No clear direction."],
} as const;

// ——— Right: the investigation ——————————————————————————————————————————

export interface Person {
  id: string;
  /** A stream or quote under this person (the research team's lanes, the customers' questions). */
  label?: string;
  quote?: string;
}

export interface Stage {
  key: string;
  people: Person[];
  name: string;
  role: string;
  /** How they pick up from what's already been found (the chain of reasoning). */
  bridge?: string;
  statement: string;
  focus: string[];
  /** The question or discovery this perspective leaves behind. */
  result: string;
  resultLabel: string;
  /** The idea, as it reads after this perspective. */
  evolution: string;
  /** A line on the plan checklist, ticked when this stage finishes. */
  plan: string;
  /** Their lens, lit in the strip when they arrive. */
  lens: { icon: string; label: string };
  /** Short label for the trail. */
  trail: string;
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
    key: "kai",
    people: [{ id: "kai" }],
    name: "Kai",
    role: "Your reality-check buddy",
    statement: "Let's start with the person who'd actually use this. Is the problem real, painful and worth solving?",
    focus: ["Real problem", "Current workarounds", "Everyday behaviour", "What parents actually want"],
    result: "What are parents actually struggling with today?",
    resultLabel: "First question becomes clearer",
    evolution: "Parents need help with specific, recurring challenges.",
    plan: "Real problem named",
    lens: { icon: "💛", label: "Real problem" },
    trail: "Kai",
  },
  {
    key: "maya",
    people: [{ id: "maya" }],
    name: "Maya",
    role: "Your tech + logic reality check",
    bridge: "Kai found something: parents aren't short of information, they're short of help in the moment.",
    statement: "So let me challenge the solution. Do we actually need AI? Can this work with real data and workflows?",
    focus: ["Technical feasibility", "Data", "AI necessity", "Integrations", "Product complexity"],
    result: "What would actually need to be built?",
    resultLabel: "New question",
    evolution: "Help with one recurring challenge; heavy AI may not be needed at first.",
    plan: "Solution challenged",
    lens: { icon: "🛠️", label: "Technical approach" },
    trail: "Maya",
  },
  {
    key: "remy",
    people: [{ id: "remy" }],
    name: "Remy",
    role: "Your experienced mentor",
    bridge: "Kai and Maya have narrowed it down. Before anyone builds anything…",
    statement: "Let's step back and make sure we're solving the right problem.",
    focus: ["Problem vs solution", "Hidden assumptions", "Second-order effects", "What would have to be true"],
    result: "What are we actually trying to change for parents?",
    resultLabel: "New question",
    evolution: "The goal: parents feeling less alone and more capable in the hard moments.",
    plan: "Right problem framed",
    lens: { icon: "🧭", label: "Hidden assumptions" },
    trail: "Remy",
  },
  {
    key: "research",
    people: [
      { id: "naya", label: "People + problem" },
      { id: "aarini", label: "Business + competition" },
      { id: "vera", label: "Technology + operations" },
    ],
    name: "Research Team",
    role: "Naya (people) · Aarini (business) · Vera (tech)",
    bridge: "Kai, Maya and Remy narrowed the question. Now: does it show up in the real world?",
    statement: "Let's find out what the world actually says.",
    focus: ["Real user signals", "Customer segments", "Competitors", "Alternatives", "Market signals", "Technical constraints", "Operational reality"],
    result: "New evidence changes the questions.",
    resultLabel: "Discovery",
    evolution: "Different parent segments experience very different problems.",
    plan: "Evidence gathered",
    lens: { icon: "🔬", label: "Market insights" },
    trail: "Research",
  },
  {
    key: "sme",
    people: [{ id: "iyer" }],
    name: "Dr Iyer",
    role: "Child & family mental health SME",
    bridge: "The research found the problem. Let me tell you where the real world makes it harder.",
    statement: "What does this actually look like inside the real world?",
    focus: ["Real workflow", "Clinical constraints", "What outsiders miss", "Safety", "Where it fits", "Where it doesn't"],
    result: "Where can technology genuinely help, and where should it not?",
    resultLabel: "New question",
    evolution: "Some needs are emotional support; others need a professional.",
    plan: "Real-world constraints",
    lens: { icon: "🩺", label: "Clinical expertise" },
    trail: "SME",
  },
  {
    key: "customers",
    people: [
      { id: "mira", label: "Already using something else", quote: "Why would I switch?" },
      { id: "asha", label: "Excited to try something new", quote: "Would I actually try this?" },
      { id: "rohan", label: "Could buy or approve it", quote: "Why would an organisation pay?" },
    ],
    name: "Customer Trio",
    role: "Mira, Asha & Rohan",
    bridge: "That sounds different from what I'd actually use…",
    statement: "Three people, three private calls, three very different reactions.",
    focus: ["Current alternatives", "Switching friction", "Early adoption", "Buyer", "Budget", "Implementation"],
    result: "The idea looks different depending on who you ask.",
    resultLabel: "Discovery",
    evolution: "The strongest first use case may be a narrower, recurring problem.",
    plan: "Customer reactions heard",
    lens: { icon: "👪", label: "Parent perspective" },
    trail: "Customers",
  },
  {
    key: "investors",
    people: [{ id: "arjun" }, { id: "leela" }, { id: "daniel" }, { id: "clara" }],
    name: "Investor Team",
    role: "Arjun, Leela, Daniel & Clara",
    bridge: "Interesting. A narrower use case changes the business model.",
    statement: "Let's see whether the business case actually hangs together.",
    focus: ["Segment", "Business model", "Go-to-market", "Unit economics", "Legal / regulatory", "Commercial risks"],
    result: "What would have to be true for this to become a real business?",
    resultLabel: "New question",
    evolution: "The model and distribution depend on which segment we choose.",
    plan: "Business case tested",
    lens: { icon: "📈", label: "Business viability" },
    trail: "Investors",
  },
  {
    key: "cofounders",
    people: [{ id: "arin" }, { id: "nia" }],
    name: "Potential Cofounders",
    role: "Arin (tech) & Nia (operations)",
    bridge: "Then maybe our MVP is much smaller than where we started.",
    statement: "If we were actually going to build this together, what would we need to figure out?",
    focus: ["MVP", "Build plan", "Operating model", "Company setup", "Founder roles", "Remaining risks"],
    result: "What do we still need to prove before committing?",
    resultLabel: "Final founder question",
    evolution: "A specific MVP, and a few things still to prove.",
    plan: "MVP & next experiment",
    lens: { icon: "🚀", label: "Next experiments" },
    trail: "Cofounders",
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
    left: ["100+ questions", "Many directions", "Many possibilities", "Lots of information", "No prioritisation", "You still have to figure out what matters"],
    right: ["Multiple perspectives", "Evidence", "Contradictions", "Refined questions", "An evolving thesis", "Clear unknowns", "A concrete next experiment"],
  },
  line: ["Regular AI gives you more answers.", "Entrepreneurial Investigator helps you figure out which questions actually matter."],
  alt: "From information overload → to investigation.",
};

// ——— Timeline ——————————————————————————————————————————————————————————

/** The left plays first, and fast. */
export const LEFT_T = {
  user: 1,
  reply: 2,
  firstQuestion: 3,
  things: 10,
  thingsEnd: 26,
  books: 12,
  bookEvery: 2.5,
  branches: 14,
  branchEvery: 1.1,
  stickies: 16,
  stickyEvery: 3,
  end: 38,
};

/** How many of the "100 things" list lines there are to reveal. */
export const THINGS_LINES = 10;

/** When each question appears: the gaps shrink (1.2 s → 0.25 s), so it speeds up. */
export const QUESTION_TIMES: number[] = (() => {
  const out: number[] = [];
  let t = LEFT_T.firstQuestion;
  for (let i = 0; i < LEFT.questions.length; i++) {
    out.push(t);
    t += Math.max(0.25, 1.2 * 0.8 ** i);
  }
  return out;
})();

/** Then the right, once the left is done, and slower: one perspective at a time. */
const START = LEFT_T.end + 2;
export const RIGHT_T = { start: START, user: START + 0.5, opener: START + 2, stages: START + 5, stage: 13, final: 0, done: 0 };
RIGHT_T.final = RIGHT_T.stages + 8 * RIGHT_T.stage;
RIGHT_T.done = RIGHT_T.final + 8;
export const DURATION = RIGHT_T.done + 3;

/** Inside a stage (seconds from its start). */
export const STAGE_T = { people: 0, name: 0.8, bridge: 1.8, statement: 3.2, focus: 4.8, focusEvery: 0.8 };
export const resultAt = (s: Stage) => STAGE_T.focus + s.focus.length * STAGE_T.focusEvery + 0.6;

export interface LeftFrame {
  user: boolean;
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
    reply: t >= LEFT_T.reply,
    questions: QUESTION_TIMES.filter((q) => q <= t).length,
    things: t >= LEFT_T.things,
    thingsShown,
    books: count(LEFT_T.books, LEFT_T.bookEvery, LEFT.books.length),
    branches: count(LEFT_T.branches, LEFT_T.branchEvery, LEFT.branches.length),
    stickies,
    scribbles: Math.min(9, Math.max(0, Math.floor((t - 5) / 3.5))),
    face: t < 4 ? "explain" : t < 12 ? "think" : t < 26 ? "whoa" : "unconvinced",
    end: t >= LEFT_T.end,
    dim: t >= RIGHT_T.start,
  };
}

export interface RightFrame {
  /** Before the left has finished: waiting its turn. */
  waiting: boolean;
  user: boolean;
  opener: boolean;
  /** The stage on stage (-1 before the first, STAGES.length once they've all been). */
  stage: number;
  /** Seconds into the current stage. */
  local: number;
  name: boolean;
  bridge: boolean;
  statement: boolean;
  focus: number;
  result: boolean;
  /** Stages that have finished (in the trail, ticked on the plan). */
  done: number;
  /** Lenses lit so far. */
  lenses: number;
  /** The idea as it reads now (-1 = the original). */
  evolution: number;
  final: boolean;
  finished: boolean;
}

export function rightAt(t: number): RightFrame {
  const raw = Math.floor((t - RIGHT_T.stages) / RIGHT_T.stage);
  const stage = t < RIGHT_T.stages ? -1 : Math.min(STAGES.length, raw);
  const inStage = stage >= 0 && stage < STAGES.length;
  const local = inStage ? t - RIGHT_T.stages - stage * RIGHT_T.stage : 0;
  const s = inStage ? STAGES[stage] : undefined;
  const result = Boolean(s && local >= resultAt(s));
  const done = stage < 0 ? 0 : inStage ? stage : STAGES.length;
  return {
    waiting: t < RIGHT_T.start,
    user: t >= RIGHT_T.user,
    opener: t >= RIGHT_T.opener,
    stage,
    local,
    name: inStage && local >= STAGE_T.name,
    bridge: Boolean(s?.bridge) && local >= STAGE_T.bridge,
    statement: inStage && local >= STAGE_T.statement,
    focus: s ? Math.max(0, Math.min(s.focus.length, Math.floor((local - STAGE_T.focus) / STAGE_T.focusEvery) + 1)) : 0,
    result,
    done,
    lenses: stage < 0 ? 0 : Math.min(STAGES.length, stage + 1),
    evolution: result ? stage : done - 1,
    final: t >= RIGHT_T.final,
    finished: t >= RIGHT_T.done,
  };
}
