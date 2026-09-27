/**
 * "Why this investigator? 2": the same idea, three journeys. Built on the
 * first story: the regular AI chat plays as before (faster), then an existing
 * validation tool, then the investigation, which gets the big window and the
 * most time. Each ends on a line you can taste; the last screen compares all
 * three. Illustrative and scripted, like the first.
 *
 * Times are script seconds (the page plays them at BASE_RATE at "1×").
 */
import { BASE_RATE, IDEA, LEFT_T, RIGHT_T, STAGES, leftAt, rightAt, type LeftFrame, type RightFrame } from "./whyDemo";

export { IDEA };

export const TITLE = "Same idea. Three different journeys.";
export const SCRIBBLE = ["From confusion", "→ to research", "→ to real understanding"];

export interface Journey {
  key: "chat" | "tools" | "investigator";
  title: string;
  subtitle: string;
  icon: string;
  /** How it ends: something you can taste (split: where it breaks on the last screen, so the lists start level). */
  end: { emoji: string; line: string; split?: number };
  /** The final comparison: what it's like (✕ for the first two, ✓ for the investigation). */
  checks: { icon: string; text: string }[];
}

export const JOURNEYS: Journey[] = [
  {
    key: "chat",
    title: "Regular AI Chat",
    subtitle: "One conversation. Endless directions.",
    icon: "💬",
    end: { emoji: "🍜", line: "A bland instant noodles in 2 minutes, or an overcooked steak after hours." },
    checks: [
      { icon: "💬", text: "You maintain the context" },
      { icon: "🤖", text: "Adapts to your prompt" },
      { icon: "👤", text: "You direct the AI" },
      { icon: "👥", text: "You choose the perspective" },
      { icon: "❓", text: "Answers what you ask" },
      { icon: "✏️", text: "You connect the dots" },
      { icon: "🗨️", text: "Information stays scattered" },
      { icon: "👍", text: "Can reinforce your framing" },
    ],
  },
  {
    key: "tools",
    title: "Existing validation tools",
    subtitle: "A lot of research. But still incomplete.",
    icon: "📄",
    end: { emoji: "🧺", line: "A DIY food kit with too many ingredients and instructions." },
    checks: [
      { icon: "📄", text: "Assessment has a defined scope" },
      { icon: "⚙️", text: "Follows its validation framework" },
      { icon: "📊", text: "You interpret the output" },
      { icon: "👥", text: "Uses a defined research lens" },
      { icon: "☰", text: "Evaluates predefined dimensions" },
      { icon: "📈", text: "You digest the research" },
      { icon: "🗒️", text: "Produces a research snapshot" },
      { icon: "⏱️", text: "Can reduce complexity to a score" },
    ],
  },
  {
    key: "investigator",
    title: "Entrepreneurial Investigator",
    subtitle: "Deep investigation. Clear understanding.",
    icon: "✦",
    end: { emoji: "🍛", line: "A perfectly slow-cooked biryani everyone wants.", split: "A perfectly slow-cooked biryani".length },
    checks: [
      { icon: "🗄️", text: "Context accumulates across investigations" },
      { icon: "🤖", text: "Stays in its investigator role" },
      { icon: "🎯", text: "You focus on the idea" },
      { icon: "👥", text: "Brings purposeful perspectives together" },
      { icon: "💡", text: "Surfaces what you should investigate next" },
      { icon: "🔗", text: "Connects evidence and perspectives" },
      { icon: "📄", text: "Builds an evolving idea model" },
      { icon: "🛡️", text: "Surfaces assumptions and contradictions" },
    ],
  },
];

// ——— The validation tool: reports pile up, then a score ————————————————————

export const TOOLS = {
  prompt: "Validate my idea: a parental assistance and therapy app.",
  running: "Running your validation…",
  steps: ["Scanning the market", "Mapping competitors", "Scoring viability"],
  /** The reports, in the order they land (x/y in % of the scene, rotation in degrees). */
  papers: [
    { key: "market", title: "Market Analysis", kind: "bars", x: 3, y: 12, r: -5 },
    { key: "competitors", title: "Competitor Research", kind: "logos", x: 37, y: 9, r: 3 },
    { key: "trends", title: "Industry Trends", kind: "line", x: 69, y: 11, r: 4 },
    { key: "customers", title: "Customer Insights", kind: "faces", x: 6, y: 36, r: 3 },
    { key: "report", title: "Long Reports", kind: "text", x: 60, y: 31, r: -3 },
    { key: "swot", title: "SWOT Analysis", kind: "grid", x: 70, y: 47, r: 5 },
    // …and they keep coming, piling on top of each other in the middle
    { key: "sizing", title: "TAM · SAM · SOM", kind: "bars", x: 33, y: 29, r: -7 },
    { key: "pricing", title: "Pricing Benchmarks", kind: "text", x: 22, y: 21, r: 6 },
    { key: "personas", title: "Persona Deck", kind: "faces", x: 44, y: 40, r: -4 },
    { key: "risks", title: "Risk Matrix", kind: "grid", x: 14, y: 50, r: 7 },
  ],
  /** What you go through with it (the yellow notes). */
  stickies: [
    "Which report do I trust?",
    "200 pages to read…",
    "It's generic, not my idea",
    "A score… but why 62?",
    "Which assumption matters most?",
    "Scores = hollow evaluation",
    "More research, more questions",
    "Everything looks important",
    "Contradictions get buried",
    "You interpret the findings",
    "More data, more noise",
    "Snapshot, not evolution",
    "So what do I do next?",
    "What should I investigate next?",
    "Still no real customers",
    "Still no real-world signal",
  ],
  score: 62,
  scoreLabel: "Viability Score",
} as const;

/** The research team's desk, as the investigation's extra detail. */
export const TEAM_TOPICS = [
  { icon: "👪", text: "Real users & needs" },
  { icon: "📊", text: "Market & competition" },
  { icon: "⚙️", text: "Technology & feasibility" },
  { icon: "❗", text: "Risks & contradictions" },
  { icon: "💡", text: "Opportunities & next steps" },
];
export const TEAM_LINE = "We'll investigate this idea with you and find what really matters.";
/** Right after "Let's investigate it.": what the investigation is about. */
export const SLOW_COOKED = ["Good ideas are slow-cooked.", "They get better when you bring different perspectives to the table."] as const;

// ——— Timeline ——————————————————————————————————————————————————————————

/** Fifteen real seconds at most, each, for the first two. */
export const SHORT_REAL = 15;
const SHORT = SHORT_REAL * BASE_RATE;
/** A breath between journeys: the ending stays up so you can read it. */
export const PAUSE = 2.4;
/** The slow-cooked line lands just after "Let's investigate it." (seconds into the investigation)… */
const SLOW_AT = RIGHT_T.opener - RIGHT_T.start + 0.6;
/** …and the investigation holds this long so it can be read. */
export const SLOW_HOLD = 3.2;

export const T2 = (() => {
  const chat = { start: 0, end: SHORT };
  // The regular chat plays its whole story, sped up to fit, and its verdict sits for the last second.
  const chatPlay = SHORT - 1;
  const tools = { start: chat.end + PAUSE, end: chat.end + PAUSE + SHORT };
  const t = tools.start;
  const toolsT = {
    prompt: t + 0.2,
    running: t + 1,
    // Faster and faster: the reports keep coming.
    papers: TOOLS.papers.map((_, i) => t + 1.6 + i * 0.55 - Math.min(i, 6) * 0.02 * i),
    // …and the notes pile up faster than you can read them.
    stickies: TOOLS.stickies.map((_, i) => t + 3 + Array.from({ length: i }, (_, k) => Math.max(0.3, 0.65 - k * 0.04)).reduce((a, b) => a + b, 0)),
    score: t + 7.2,
    face: t + 3.2,
    end: tools.end - 1.4,
  };
  // The investigation: the first story's right side, from its start to its end, in the big window.
  const invStart = tools.end + PAUSE;
  const inv = { start: invStart, slow: invStart + SLOW_AT, end: invStart + (RIGHT_T.final - RIGHT_T.start) + SLOW_HOLD };
  // The biryani, and its list, get their moment before everything's side by side.
  const final = inv.end + PAUSE + 1.6;
  const cta = final + 1.2;
  return { chat, chatPlay, tools, toolsT, inv, final, cta, duration: cta + 6 };
})();
export const DURATION2 = T2.duration;
export const RUN_SECONDS2 = Math.round(DURATION2 / BASE_RATE);

export type Phase = "chat" | "tools" | "investigator" | "final";

export interface ToolsFrame {
  /** Before its turn. */
  waiting: boolean;
  prompt: boolean;
  running: boolean;
  /** Which step of "Running your validation…" it's on (0–2). */
  step: number;
  papers: number;
  stickies: number;
  /** The "?" around you, as it all piles up. */
  scribbles: number;
  /** The viability gauge, 0 → 62. */
  score: number;
  face: "think" | "unconvinced";
  end: boolean;
  dim: boolean;
}

export interface Frame2 {
  phase: Phase;
  chat: LeftFrame;
  tools: ToolsFrame;
  investigator: RightFrame;
  /** The investigation has started (its window is open). */
  invOpen: boolean;
  /** "Good ideas are slow-cooked…", under the opener. */
  slowCooked: boolean;
  /** The research team is at the desk (their topics show). */
  team: boolean;
  invEnd: boolean;
  /** Each journey's list shows under its ending, as soon as it has ended. */
  chatDone: boolean;
  toolsDone: boolean;
  cta: boolean;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function frame2(t: number): Frame2 {
  // Each window keeps the floor through its pause, so its ending can be read.
  const phase: Phase = t < T2.tools.start ? "chat" : t < T2.inv.start ? "tools" : t < T2.final ? "investigator" : "final";

  // The regular chat: its whole story, compressed to fit its window.
  const chatScript = clamp(t / T2.chatPlay, 0, 1) * LEFT_T.end;
  const chat = { ...leftAt(t >= T2.chatPlay ? LEFT_T.end : chatScript), dim: false };

  const T = T2.toolsT;
  const scoreAt = clamp((t - T.score) / 1.6, 0, 1);
  const tools: ToolsFrame = {
    waiting: t < T2.tools.start,
    prompt: t >= T.prompt,
    running: t >= T.running,
    step: clamp(Math.floor((t - T.running) / 1.8), 0, TOOLS.steps.length - 1),
    papers: T.papers.filter((x) => x <= t).length,
    stickies: T.stickies.filter((x) => x <= t).length,
    scribbles: clamp(Math.floor((t - T.face) / 0.9), 0, 7),
    score: Math.round(scoreAt * TOOLS.score),
    face: t < T.stickies[1] ? "think" : "unconvinced",
    end: t >= T.end,
    dim: false,
  };

  // The investigation: the first story's right side, played from its start, holding on the slow-cooked line.
  const elapsed = Math.max(0, t - T2.inv.start);
  const invScript = RIGHT_T.start + (elapsed < SLOW_AT ? elapsed : Math.max(SLOW_AT, elapsed - SLOW_HOLD));
  const investigator = { ...rightAt(Math.min(invScript, RIGHT_T.final + 0.5)), waiting: t < T2.inv.start };
  const research = STAGES.findIndex((s) => s.key === "research");
  return {
    phase,
    chat,
    tools,
    investigator,
    invOpen: t >= T2.inv.start,
    slowCooked: t >= T2.inv.slow && investigator.stage < 0,
    team: investigator.stage === research && investigator.local >= 1.2,
    invEnd: t >= T2.inv.end,
    chatDone: t >= T2.chat.end,
    toolsDone: t >= T2.tools.end,
    cta: t >= T2.cta,
  };
}

/** How wide each window is (fr units): the one playing gets the room; the investigation, the most. */
export function widths(phase: Phase): [number, number, number] {
  if (phase === "chat") return [2.4, 1, 1];
  if (phase === "tools") return [1, 2.4, 1];
  if (phase === "investigator") return [0.8, 0.8, 3];
  return [1, 1, 1.5];
}
