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
  /** How it ends: something you can taste. */
  end: { emoji: string; line: string };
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
    end: { emoji: "🍛", line: "A perfectly slow-cooked biryani everyone wants." },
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
    { key: "market", title: "Market Analysis", kind: "bars", x: 4, y: 20, r: -5 },
    { key: "competitors", title: "Competitor Research", kind: "logos", x: 38, y: 17, r: 3 },
    { key: "trends", title: "Industry Trends", kind: "line", x: 68, y: 19, r: 4 },
    { key: "customers", title: "Customer Insights", kind: "faces", x: 8, y: 47, r: 3 },
    { key: "report", title: "Long Reports", kind: "text", x: 58, y: 40, r: -3 },
    { key: "swot", title: "SWOT Analysis", kind: "grid", x: 70, y: 52, r: 5 },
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

// ——— Timeline ——————————————————————————————————————————————————————————

/** Fifteen real seconds at most, each, for the first two. */
export const SHORT_REAL = 15;
const SHORT = SHORT_REAL * BASE_RATE;

export const T2 = (() => {
  const chat = { start: 0, end: SHORT };
  // The regular chat plays its whole story, sped up to fit, and its verdict sits for the last second.
  const chatPlay = SHORT - 1;
  const tools = { start: chat.end, end: chat.end + SHORT };
  const t = tools.start;
  const toolsT = {
    prompt: t + 0.2,
    running: t + 1.2,
    papers: TOOLS.papers.map((_, i) => t + 2 + i * 0.8),
    score: t + 2 + TOOLS.papers.length * 0.8 + 0.2,
    face: t + 3.5,
    end: tools.end - 1.6,
  };
  // The investigation: the first story's right side, from its start to its end, in the big window.
  const inv = { start: tools.end, end: tools.end + (RIGHT_T.final - RIGHT_T.start) };
  const final = inv.end + 1.4;
  const checkEvery = 0.3;
  const cta = final + 0.6 + 8 * checkEvery + 0.6;
  return { chat, chatPlay, tools, toolsT, inv, final, checkEvery, cta, duration: cta + 3 };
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
  /** The research team is at the desk (their topics show). */
  team: boolean;
  invEnd: boolean;
  /** How many checklist rows are showing (per journey) on the final screen. */
  checks: number;
  cta: boolean;
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function frame2(t: number): Frame2 {
  const phase: Phase = t < T2.chat.end ? "chat" : t < T2.tools.end ? "tools" : t < T2.final ? "investigator" : "final";

  // The regular chat: its whole story, compressed to fit its window.
  const chatScript = clamp(t / T2.chatPlay, 0, 1) * LEFT_T.end;
  const chat = { ...leftAt(t >= T2.chatPlay ? LEFT_T.end : chatScript), dim: t >= T2.chat.end };

  const T = T2.toolsT;
  const papers = TOOLS.papers.length;
  const scoreAt = clamp((t - T.score) / 1.6, 0, 1);
  const tools: ToolsFrame = {
    waiting: t < T2.tools.start,
    prompt: t >= T.prompt,
    running: t >= T.running,
    step: clamp(Math.floor((t - T.running) / 1.8), 0, TOOLS.steps.length - 1),
    papers: T.papers.filter((x) => x <= t).length,
    score: Math.round(scoreAt * TOOLS.score),
    face: t < T.face + papers * 0.5 ? "think" : "unconvinced",
    end: t >= T.end,
    dim: t >= T2.tools.end,
  };

  // The investigation: the first story's right side, played from its start.
  const invScript = RIGHT_T.start + Math.max(0, t - T2.inv.start);
  const investigator = { ...rightAt(Math.min(invScript, RIGHT_T.final + 0.5)), waiting: t < T2.inv.start };
  const research = STAGES.findIndex((s) => s.key === "research");
  const checksFrom = T2.final + 0.6;
  return {
    phase,
    chat,
    tools,
    investigator,
    invOpen: t >= T2.inv.start,
    team: investigator.stage === research && investigator.local >= 1.2,
    invEnd: t >= T2.inv.end,
    checks: t < checksFrom ? 0 : clamp(1 + Math.floor((t - checksFrom) / T2.checkEvery), 0, 8),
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
