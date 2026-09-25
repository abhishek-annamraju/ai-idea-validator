import { PROVENANCE_LABELS, type InvestigationResult } from "../types";
import { droppablePlan, isResearchRequest, ownerOf, routeQuestion, sharedWords, similarity, type DraftFinding, type MissionOutput } from "./director";
import { RESEARCHER_BY_ID, type ResearcherId } from "./team";
import { BRIEF_QUESTIONS, type BriefPoint, type BriefQuestionKey, type BriefStrength, type ProblemBrief, type ResearchContext, type ResearchFinding, type ResearchMission, type ResearchSession, type SegmentRow } from "./types";

/**
 * The team without a live model or web search. It is strictly honest: it can't
 * see the outside world, so it never claims to have. Everything it "finds" comes
 * from what you've told it — your words, your conversations, your untested
 * assumptions — labelled as such, plus precisely what would settle each open
 * question. When live research is configured, the live engine takes over.
 */

export interface DraftLine {
  speaker: ResearcherId;
  text: string;
  /** Her face for this line (one of her own; inferred when missing). */
  emotion?: string;
}

/** The idea's fields can carry emoji and **bold** from the chat; quoted snippets are plain text. */
const plain = (t: string) => t.replace(/\*\*|__/g, "").replace(/\p{Extended_Pictographic}\uFE0F?/gu, "");
const short = (t: string, n = 70) => {
  const x = plain(t).replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  return x.length > n ? `${x.slice(0, n - 1).trim()}…` : x;
};
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

// ---- The meeting ----------------------------------------------------------------
//
// They don't open with questions. One of them says, in a line, what they
// understood; then each lays out her part of the plan; then one question: any
// changes before we start? Your answer adjusts the plan, and they go to work in
// the background, telling you there's no need to wait around.

/** What they understood, in one line (their own words, from what you've said). */
export function understoodLine(c: ResearchContext): string {
  if (c.idea.understanding) return lower(short(c.idea.understanding, 200));
  const who = c.idea.users ? short(c.idea.users, 50) : "people";
  const pain = c.idea.problem ? lower(short(c.idea.problem, 80)) : lower(short(c.idea.headline, 80));
  const fix = c.idea.solution ? `, and you want to fix it with ${lower(short(c.idea.solution, 70))}` : "";
  return `${who} struggle with ${pain}${fix}`;
}

/** How a plan item sounds when she says it out loud. */
const SPOKEN: Record<string, string> = {
  "Find the tribe": "who actually has this problem, segment by segment, and who feels it most",
  "Find the pain & staying power": "how often it hits, how much it hurts, and whether it keeps coming back",
  "Find the behaviour & language": "what people really do about it today, in their own words",
  "Find the trigger & the barrier": "what makes it urgent, and what stops people from changing",
  "Find the tribe & the pain": "who has this problem and how much it hurts",
  "Find the behaviour & the barrier": "what people do about it today, and what stops them changing",
  "Is the pain real?": "whether the pain is real: who feels it most, and what they do about it today",
  "Say vs. do": "where what people say and what they actually do disagree",
  "Who already solves this": "who already solves this, including the substitutes nobody calls competitors",
  "What's been tried": "who's tried this before and what happened to them",
  "What it depends on": "what it depends on to work: data, integrations, infrastructure",
  "Real-world operation": "what running it every day actually takes",
};

export function spokenPlanItem(m: ResearchMission): string {
  if (m.origin === "user") return `"${short(m.question, 70)}", since you asked`;
  if (m.title === "Test an assumption") {
    const a = m.question.match(/"(.+)"/)?.[1];
    return a ? `whether your assumption that "${lower(short(a, 70))}" holds up` : "one of the assumptions you're leaning on";
  }
  return SPOKEN[m.title] ?? lower(m.title.replace(/[?.]$/, ""));
}

const joinAnd = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join("; ")}; and ${xs[xs.length - 1]}`);

/** Each researcher's part of the plan, as she'd say it. */
function planLines(plan: ResearchMission[]): DraftLine[] {
  const own = (id: ResearcherId) => droppablePlan(plan).filter((m) => m.researcherIds[0] === id).map(spokenPlanItem);
  const lines: DraftLine[] = [
    { speaker: "business", emotion: "explain", text: "Here's the plan. We start together, with a quick signal scan to see whether this shows up in the world at all." },
  ];
  const naya = own("problem");
  const aarini = own("business");
  const vera = own("technology");
  const brief = plan.some((m) => m.task === "problem_brief" && m.status !== "skipped") ? " At the end, I'll pull it all together, segment by segment." : "";
  if (naya.length) lines.push({ speaker: "problem", emotion: "determined", text: `Then I'll dig into ${joinAnd(naya)}.${brief}` });
  if (aarini.length) lines.push({ speaker: "business", emotion: "laptop", text: `I'll follow the money: ${joinAnd(aarini)}.` });
  if (vera.length) lines.push({ speaker: "technology", emotion: "tablet", text: `And I'll try to break it: ${joinAnd(vera)}. If it survives, I'll believe it.` });
  return lines;
}

export const PLAN_QUESTION: DraftLine = {
  speaker: "problem",
  emotion: "idea",
  text: "That's the plan. Anything you'd change, add or drop before we start?",
};

export function meetingOpen(c: ResearchContext, webResearch: boolean, plan: ResearchMission[]): DraftLine[] {
  const read = c.conversations.length ? ` We've read everything, including your chats with ${c.conversations.map((x) => x.with).join(" and ")}.` : "";
  const lines: DraftLine[] = [
    { speaker: "problem", emotion: "listen", text: `So here's what we understood: ${understoodLine(c)}.${read}` },
    ...planLines(plan),
  ];
  if (!webResearch) {
    lines.push({
      speaker: "technology",
      emotion: "hmm",
      text: "One thing up front: our live web search isn't switched on right now. So we only work from what you've told us, and anything we can't check stays an open question. No guessing.",
    });
  }
  lines.push(PLAN_QUESTION);
  return lines;
}

const GO_AHEAD = /^(no|nope|nothing( specific)?|none|all good|go ahead|go|start|yes|yep|sure|ok(ay)?|perfect|great|sounds (good|great)|looks (good|great)|go for it|not really|no changes?|let'?s go|keep going|go on|carry on|continue|proceed|move on|next)([,.! ]+(go ahead|start|thanks|thank you|let'?s go|go for it|keep going|go on|carry on|continue|proceed))*[.! ]*$/i;

/** Your answer in the meeting → what you want looked at (empty if "go ahead"). */
export function prioritiesFrom(text: string): string[] {
  const t = text.trim();
  if (!t || GO_AHEAD.test(t)) return [];
  return t
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 8)
    .slice(0, 4);
}

/** Other words you might use for a plan item when asking to drop it. */
const ALIASES: Record<string, string> = {
  "Is the pain real?": "pain problem severity",
  "Say vs. do": "behaviour behavior habits workarounds",
  "Who already solves this": "competition competitors competitive market alternatives landscape",
  "What's been tried": "history past failed attempts tried before",
  "What it depends on": "technical tech technology data integrations dependencies feasibility",
  "Real-world operation": "technical tech technology operations operational daily running scale",
};

const DROP = /\b(skip|drop|leave out|don'?t (bother|need|look|worry)|no need|not interested|ignore|forget( about)?|cut|remove)\b/i;

/**
 * Your answer to "any changes?" → what to add and what to drop. A sentence that
 * asks to leave something out drops the plan item it names; anything else is
 * something to add.
 */
export function planFeedback(text: string, plan: ResearchMission[]): { priorities: string[]; skip: string[] } {
  const skip: string[] = [];
  const priorities: string[] = [];
  for (const sentence of prioritiesFrom(text)) {
    if (DROP.test(sentence)) {
      const scored = droppablePlan(plan).map((m) => ({ m, n: sharedWords(sentence, `${m.title} ${spokenPlanItem(m)} ${ALIASES[m.title] ?? ""}`) }));
      const best = Math.max(0, ...scored.map((x) => x.n));
      if (best > 0) {
        for (const x of scored) if (x.n === best && !skip.includes(x.m.title)) skip.push(x.m.title);
        continue;
      }
    }
    priorities.push(sentence);
  }
  return { priorities, skip };
}

/** How they leave you: it takes a while, you don't have to wait, they'll text you. */
export const LEAVING_LINES: DraftLine[] = [
  { speaker: "business", emotion: "grin", text: "Right, we're starting. Fair warning: this takes a while. Real research does." },
  { speaker: "technology", emotion: "laptop", text: "You don't have to wait here. Go do other things, and we'll text you the moment we find something worth knowing." },
  { speaker: "problem", emotion: "content", text: "And it'll all be on the board when you come back. Or stay and watch it fill up. Your call." },
];

/** When you pause them for questions, and when you send them back to work. */
export const PAUSE_LINE: DraftLine = { speaker: "technology", emotion: "sip", text: "Pens down. We're all ears. What's on your mind?" };
export const RESUME_LINE: DraftLine = { speaker: "business", emotion: "grin", text: "Right, back to it. We'll pick up exactly where we left off." };
/** After the signal scan, when you tell them to keep going. */
export const SPLIT_UP_LINE: DraftLine = {
  speaker: "business",
  emotion: "grin",
  text: "On it. We split up from here, each to her own desk. We'll text you when something turns up.",
};

/** When you ask them to run the signal scan again. */
export const RETRY_SCAN_LINE: DraftLine = {
  speaker: "problem",
  emotion: "determined",
  text: "Fair. Let's run the scan again from scratch. Same questions, fresh searches. Give us a minute.",
};

export function meetingReply(
  c: ResearchContext,
  feedback: { priorities: string[]; skip: string[] },
  webResearch: boolean,
  plan: ResearchMission[] = [],
): DraftLine[] {
  const lines: DraftLine[] = [];
  const acknowledged = new Set<ResearcherId>();
  for (const p of feedback.priorities) {
    const owner = ownerOf(p) ?? "problem";
    if (acknowledged.has(owner)) continue;
    acknowledged.add(owner);
    const ack: Record<ResearcherId, DraftLine> = {
      problem: { speaker: "problem", emotion: "determined", text: `Good. I'm adding "${short(p, 60)}", and I'll look at it through what people actually do, not just what they say.` },
      business: { speaker: "business", emotion: "grin", text: `Good point. "${short(p, 60)}" goes on my list: who's actually paying, not just who sounds interested.` },
      technology: { speaker: "technology", emotion: "think", text: `I'll take "${short(p, 60)}". That's exactly the kind of assumption I like to try to break early.` },
    };
    lines.push(ack[owner]);
  }
  if (feedback.skip.length) {
    const owner = plan.find((m) => m.title === feedback.skip[0])?.researcherIds[0] ?? "business";
    const face: Record<ResearcherId, string> = { problem: "content", business: "listen", technology: "sip" };
    const names = feedback.skip.map((t) => `"${t.replace(/[?.]$/, "")}"`).join(" and ");
    lines.push({ speaker: owner, emotion: face[owner], text: `Fine by me. I'll leave out ${names}, and put that time into the rest.` });
  }
  if (!feedback.priorities.length && !feedback.skip.length) {
    lines.push({ speaker: "problem", emotion: "content", text: "Then we go with the plan as it is." });
  }
  if (!webResearch && feedback.priorities.length) {
    lines.push({ speaker: "technology", emotion: "hmm", text: "Without live search we can't check the outside world yet, so what we can't verify stays an open question. We won't guess." });
  }
  void c;
  return [...lines, ...LEAVING_LINES];
}

// ---- Missions ---------------------------------------------------------------------

const SETTLE: Record<ResearcherId, string> = {
  problem: "a handful of conversations with people who have this problem, asking what they did the last time it happened",
  business: "a real list of what people use today (spreadsheets and doing nothing included) and what they pay for it, from sources we can cite",
  technology: "where the data would come from, who owns it, and what it takes to connect to the systems people already use",
};

/** What would settle each planned question (so every mission leaves a distinct, useful lead). */
const SETTLE_MISSION: Record<string, string> = {
  "Find the tribe": "where the people with this problem gather and describe themselves (roles, company sizes, places, life stages), so the segments come from them, not from us",
  "Find the pain & staying power": "how often it hits and what it costs each time, from people who've lived it, and whether they keep coming back to fix it",
  "Find the behaviour & language": "what people actually do and spend today, in their own words, from forums, reviews and support threads",
  "Find the trigger & the barrier": "the moment people start looking for a fix, and what stopped the ones who didn't switch",
  "Find the tribe & the pain": "where the people with this problem gather, and how often and how badly it hits them",
  "Find the behaviour & the barrier": "what people do today in their own words, and what stops them from changing",
  "Is the pain real?": "a few conversations with people who have this problem, asking what they did the last time it happened and what it cost them",
  "Say vs. do": "what people actually do rather than say: the workarounds they've built and the time or money they already spend coping",
  "Who already solves this": "a sourced list of what people use today: tools, spreadsheets, agencies, and simply living with it",
  "What's been tried": "company histories and shutdown write-ups of earlier attempts at this, with sources",
  "What it depends on": "where the data would come from, who owns it, and what connecting to the systems already in use takes",
  "Real-world operation": "what running it daily takes: who fixes it when it's wrong, which rules apply, and what breaks at scale",
};

/** Themes that often matter more than the idea's headline suggests. */
const THEMES: { word: RegExp; title: string; theme: string; owner: ResearcherId }[] = [
  { word: /\btrust\w*/gi, title: "Is trust the real barrier?", theme: "trust", owner: "problem" },
  { word: /\b(adopt\w*|habit\w*|behaviou?r\w*)/gi, title: "Is changing habits the real barrier?", theme: "changing habits", owner: "problem" },
  { word: /\b(pay|price\w*|pricing|budget\w*)/gi, title: "Is the real question who pays?", theme: "who pays", owner: "business" },
  { word: /\b(data)\b/gi, title: "Is the data the real bottleneck?", theme: "the data", owner: "technology" },
  { word: /\b(integrat\w*)/gi, title: "Is integration the real bottleneck?", theme: "integration", owner: "technology" },
  { word: /\b(regulat\w*|complian\w*|legal)/gi, title: "Could the rules decide this?", theme: "the rules", owner: "technology" },
];

function contextCorpus(c: ResearchContext): string {
  return [
    ...c.conversations.flatMap((x) => [x.after, ...x.changes]),
    ...c.evidence.map((e) => e.statement),
    ...c.assumptions,
    ...c.unknowns,
    ...c.userPriorities,
  ].join(" \n ");
}

/**
 * The team's reasoning without the live engine. `why` says why the outside world
 * wasn't reached this time (default: live web research is off).
 */
export function runMissionOffline(session: ResearchSession, m: ResearchMission, why?: string): MissionOutput {
  const c = session.context;
  if (m.task === "problem_brief") return { findings: [], sources: [], moments: [], webResearch: false, brief: offlineProblemBrief(session) };
  const out = m.step === 0 ? signalScan(c, why) : ownMission(session, m);
  // Naya labels what kind of evidence each finding is.
  return { ...out, findings: out.findings.map((f) => (f.researcherId === "problem" && !f.evidenceType ? { ...f, evidenceType: evidenceFromProvenance(f.provenance) } : f)) };
}

function evidenceFromProvenance(p: string): string {
  return p === "user_statement" ? "user_statement" : p === "assumption" ? "assumption" : p === "unknown" ? "unknown" : "ai_inference";
}

// ---- Naya pulls it together (offline) ----------------------------------------------

const BRIEF_CUES: Record<BriefQuestionKey, (f: ResearchFinding) => boolean> = {
  who: (f) => f.signal === "tribe" || Boolean(f.segment) || /\b(who|people|owners?|users?|customers?|teams?|managers?)\b/i.test(f.statement),
  what: (f) => f.dimension === "problem_severity" || f.signal === "words",
  howOften: (f) => /\b(often|daily|weekly|monthly|every|recurring|frequen\w*|again)\b/i.test(f.statement),
  severity: (f) => /\b(cost\w*|severe|pain\w*|hours?|waste\w*|lose|losing|expensive|stress\w*)\b/i.test(f.statement),
  today: (f) => f.kind === "substitute" || /\b(today|workaround\w*|spreadsheet\w*|manual\w*|currently|instead)\b/i.test(f.statement),
  whyNot: (f) => /\b(barrier\w*|trust|habit\w*|switch\w*|effort|complex\w*|why (they|people) (don'?t|haven'?t))\b/i.test(f.statement),
  whenUrgent: (f) => /\b(trigger\w*|urgent|when|after|during|once|moment)\b/i.test(f.statement),
  whichSegments: (f) => Boolean(f.segment),
};

function strengthOf(fs: ResearchFinding[]): BriefStrength {
  const sourced = fs.filter((f) => f.sourceIds.length).length;
  return sourced >= 3 ? "strong" : sourced >= 1 ? "some" : fs.length ? "weak" : "unknown";
}

/**
 * Naya's brief without a model: every point is one of the team's findings (the
 * best-backed first), grouped by the segments the findings name. Where nothing
 * shows it, it says so.
 */
export function offlineProblemBrief(session: ResearchSession): ProblemBrief {
  const all = session.findings.filter((f) => f.researcherId === "problem" || f.signal === "tribe" || f.signal === "words" || Boolean(f.segment));
  const ranked = [...all].sort((a, b) => b.sourceIds.length - a.sourceIds.length);
  const answers = Object.fromEntries(
    BRIEF_QUESTIONS.map(({ key }) => {
      const hits = ranked.filter((f) => f.kind !== "lead" && f.kind !== "unknown" && BRIEF_CUES[key](f)).slice(0, 3);
      const point: BriefPoint = hits.length
        ? { text: hits[0].statement, findingIds: hits.map((f) => f.id), strength: strengthOf(hits) }
        : { text: "Nothing the team has found shows this yet.", findingIds: [], strength: "unknown" };
      return [key, point];
    }),
  ) as Record<BriefQuestionKey, BriefPoint>;

  const bySegment = new Map<string, ResearchFinding[]>();
  for (const f of all) if (f.segment) bySegment.set(f.segment, [...(bySegment.get(f.segment) ?? []), f]);
  const cell = (fs: ResearchFinding[], key: BriefQuestionKey) => {
    const hit = fs.find((f) => BRIEF_CUES[key](f));
    return hit ? short(hit.statement, 70) : "unknown";
  };
  const segments: SegmentRow[] = [...bySegment.entries()]
    .map(([segment, fs]) => ({
      segment,
      frequency: cell(fs, "howOften"),
      severity: cell(fs, "severity"),
      workaround: cell(fs, "today"),
      spend: "unknown",
      trigger: cell(fs, "whenUrgent"),
      barriers: cell(fs, "whyNot"),
      urgency: "unknown",
      evidence: strengthOf(fs),
      findingIds: fs.map((f) => f.id),
    }))
    .sort((a, b) => b.findingIds.length - a.findingIds.length)
    .slice(0, 5);
  const top = segments.find((r) => r.evidence === "strong" || r.evidence === "some");
  const sourced = ranked.filter((f) => f.sourceIds.length);
  const unsourced = all.filter((f) => !f.sourceIds.length && f.kind !== "unknown" && f.kind !== "lead");
  return {
    answers,
    leaning: top
      ? {
          text: `The strongest evidence currently points toward ${top.segment}, because ${lower(short(bySegment.get(top.segment)![0].statement, 140))}`,
          findingIds: top.findingIds,
          strength: top.evidence,
        }
      : undefined,
    segments,
    strongest: sourced.slice(0, 2).map((f) => f.statement),
    weakest: unsourced.slice(0, 2).map((f) => `${f.statement} (not backed by a source yet)`),
    differences: [],
    supports: all.filter((f) => f.polarity === "supporting").slice(0, 3).map((f) => f.statement),
    contradicts: all.filter((f) => f.polarity === "contradictory").slice(0, 3).map((f) => f.statement),
    unknowns: [
      ...all.filter((f) => f.kind === "unknown").slice(0, 3).map((f) => f.statement),
      ...BRIEF_QUESTIONS.filter(({ key }) => answers[key].strength === "unknown").slice(0, 3).map(({ label }) => label),
    ].slice(0, 5),
    live: false,
    createdAt: Date.now(),
  };
}

function signalScan(c: ResearchContext, why = "live web research is off, so nobody has looked beyond your notes"): MissionOutput {
  const findings: DraftFinding[] = [
    {
      researcherId: "problem",
      statement: `We can't yet say who's talking about this in the wider world: ${why}.`,
      kind: "unknown",
      provenance: "unknown",
      polarity: "neutral",
      dimension: "problem_severity",
      sourceIndexes: [],
      confidence: "high",
      signal: "conversation",
    },
  ];
  if (c.idea.users) {
    findings.push({
      researcherId: "problem",
      statement: `From what you've told us, the people closest to this are ${lower(short(c.idea.users, 90))}. That's your read so far; we haven't heard from them yet.`,
      kind: "pattern",
      provenance: "user_statement",
      polarity: "neutral",
      dimension: "user_need",
      sourceIndexes: [],
      confidence: "medium",
      signal: "tribe",
    });
  }
  if (c.idea.problem) {
    findings.push({
      researcherId: "problem",
      statement: `In your words, the problem is: "${short(c.idea.problem, 110)}". That's the phrasing we'd listen for in the wild.`,
      kind: "pattern",
      provenance: "user_statement",
      polarity: "neutral",
      dimension: "problem_severity",
      sourceIndexes: [],
      confidence: "medium",
      signal: "words",
    });
  }
  findings.push({
    researcherId: "business",
    statement: `Where we'd look first: places where ${c.idea.users ? lower(short(c.idea.users, 50)) : "the people involved"} compare notes, reviews of the tools they use today, and job posts that describe the workaround.`,
    kind: "lead",
    provenance: "ai_inference",
    polarity: "neutral",
    dimension: "market_opportunity",
    sourceIndexes: [],
    confidence: "low",
    signal: "outside",
  });
  const last = c.conversations[c.conversations.length - 1];
  if (last) {
    findings.push({
      researcherId: "technology",
      statement: `The first clue comes from your own conversations: after talking with ${last.with}, "${short(last.after, 120)}"`,
      kind: "signal",
      provenance: "ai_inference",
      polarity: "neutral",
      dimension: "evidence_quality",
      sourceIndexes: [],
      confidence: "low",
      signal: "clue",
    });
  }
  return {
    findings,
    sources: [],
    moments: [
      {
        lines: [
          { researcherId: "problem", emotion: "hmm", text: "Without live search, I can only work from what you've told us so far." },
          { researcherId: "business", emotion: "listen", text: "Same here. I'm not naming a single company I can't source." },
          { researcherId: "technology", emotion: "sip", text: "Then we're precise about what would settle each question, and where we'd look. That's still worth something." },
        ],
        aboutFindings: [0],
      },
    ],
    webResearch: false,
  };
}

function ownMission(session: ResearchSession, m: ResearchMission): MissionOutput {
  const c = session.context;
  const who = m.researcherIds[0];
  const r = RESEARCHER_BY_ID[who];
  const findings: DraftFinding[] = [];
  const mine = (t: string) => ownerOf(t) === who;

  if (m.origin === "user" || m.origin === "rabbit_hole" || m.origin === "follow_up") {
    findings.push({
      researcherId: who,
      statement: `${m.origin === "user" ? `You asked: "${short(m.question, 90)}".` : `"${short(m.question, 90)}"`} We can't check that against the outside world right now; what would settle it is ${SETTLE[who]}.`,
      kind: "unknown",
      provenance: "unknown",
      polarity: "neutral",
      dimension: m.dimension,
      sourceIndexes: [],
      confidence: "high",
    });
  }

  // What the idea already takes for granted in my beat: still untested.
  const assumptions = c.assumptions.filter(mine).slice(0, 2);
  for (const a of assumptions) {
    findings.push({
      researcherId: who,
      statement: `Still untested: ${lower(short(a, 120))}. Nothing we've seen confirms it yet.`,
      kind: "unknown",
      provenance: "assumption",
      polarity: "neutral",
      dimension: m.dimension,
      sourceIndexes: [],
      confidence: "medium",
    });
  }
  // Evidence that already pulls against the idea in my beat.
  const against = c.evidence.find((e) => e.polarity === "contradictory" && mine(e.statement));
  if (against) {
    findings.push({
      researcherId: who,
      statement: `Something from your earlier conversations already cuts against the idea: ${lower(short(against.statement, 130))}`,
      kind: "risk",
      provenance: "ai_inference",
      polarity: "contradictory",
      dimension: against.dimension ?? m.dimension,
      sourceIndexes: [],
      confidence: "medium",
      challenges: c.idea.headline,
    });
  }
  const unknown = c.unknowns.find((u) => mine(u) && !findings.some((f) => similarity(f.statement, u) > 0.6));
  if (unknown) {
    findings.push({
      researcherId: who,
      statement: `Open question on my side: ${lower(short(unknown, 120))}`,
      kind: "unknown",
      provenance: "unknown",
      polarity: "neutral",
      dimension: m.dimension,
      sourceIndexes: [],
      confidence: "medium",
    });
  }
  if (m.origin === "plan") {
    findings.push({
      researcherId: who,
      statement: `${/[?.!]$/.test(m.title) ? m.title : `${m.title}.`} What would settle it: ${SETTLE_MISSION[m.title] ?? SETTLE[who]}.`,
      kind: "lead",
      provenance: "ai_inference",
      polarity: "neutral",
      dimension: m.dimension,
      sourceIndexes: [],
      confidence: "low",
    });
  }

  // Cross-talk: when something here echoes a colleague's finding, they say so.
  const moments: MissionOutput["moments"] = [];
  findings.forEach((f, i) => {
    if (moments.length) return;
    const echo = session.findings.find((g) => g.researcherId !== who && similarity(g.statement, f.statement) >= 0.34);
    if (!echo) return;
    const other = RESEARCHER_BY_ID[echo.researcherId];
    moments.push({
      lines: [
        { researcherId: who, emotion: "idea", text: `${other.name}, this connects to what you flagged: "${short(echo.statement, 80)}"` },
        { researcherId: echo.researcherId, emotion: "think", text: "Then it's not just one of us seeing it. Let's keep those two together." },
      ],
      aboutFindings: [i],
    });
  });

  // A rabbit hole: a theme your conversations keep returning to that the idea itself doesn't mention.
  let rabbitHole: MissionOutput["rabbitHole"];
  const pitch = `${c.idea.headline} ${c.idea.solution}`.toLowerCase();
  if (!session.rabbitHoles.length) {
    // The theme your notes return to most, if the idea itself never mentions it — and it's my beat.
    const corpus = contextCorpus(c);
    const theme = THEMES.map((t) => ({ t, n: corpus.match(t.word)?.length ?? 0 }))
      .filter((x) => x.n >= 2 && !new RegExp(x.t.word.source, "i").test(pitch))
      .sort((a, b) => b.n - a.n)[0]?.t;
    if (theme && theme.owner === who) {
      rabbitHole = {
        researcherId: who,
        title: theme.title,
        why: `${theme.theme.charAt(0).toUpperCase() + theme.theme.slice(1)} keeps coming up in your conversations and notes, but the idea itself doesn't mention it.`,
        question: `How much does ${theme.theme} decide whether this works, compared with the product itself?`,
        valuable: true,
      };
    }
  }

  void r;
  return { findings, sources: [], moments, rabbitHole, webResearch: false };
}

// ---- Talking to the team ------------------------------------------------------------

export interface TeamAnswer {
  lines: DraftLine[];
  /** A request to look into something becomes a mission for whoever owns it. */
  newMission?: { researcherId: ResearcherId; question: string };
}

export function answerOffline(session: ResearchSession, text: string): TeamAnswer {
  const route = routeQuestion(text, session);
  const lead = RESEARCHER_BY_ID[route.lead];
  if (isResearchRequest(text)) {
    return {
      lines: [
        {
          speaker: lead.id,
          emotion: ({ problem: "determined", business: "grin", technology: "think" } as const)[lead.id],
          text: `${({ problem: "On it. I'll go and see what people actually say about that", business: "Ooh, good one. I'll go and find out who's actually paying for that", technology: "Noted. I'll try to break that one" } as const)[lead.id]}${session.webResearch ? "" : " — and I'll be upfront about anything we can't verify without live search"}.`,
        },
      ],
      newMission: { researcherId: lead.id, question: text.trim() },
    };
  }
  const relevant = [...session.findings]
    .map((f) => ({ f, score: similarity(text, f.statement) + (f.researcherId === lead.id ? 0.2 : 0) + (f.id === route.findingId ? 1 : 0) }))
    .filter((x) => x.score >= 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.f);
  const lines: DraftLine[] = [];
  if (relevant.length) {
    const [first, second] = relevant;
    const why =
      first.provenance === "unknown"
        ? "That one's still genuinely open."
        : first.sourceIds.length
          ? "That's from a source you can open in the full investigation."
          : `To be clear, that's ${PROVENANCE_LABELS[first.provenance].toLowerCase()}, not something we've verified outside.`;
    lines.push({
      speaker: first.researcherId,
      emotion: ({ problem: "listen", business: "explain", technology: "tablet" } as const)[first.researcherId],
      text: `Here's what I have: ${lower(first.statement)} ${why}`,
    });
    if (second && second.researcherId !== first.researcherId) {
      lines.push({ speaker: second.researcherId, emotion: "think", text: `And from my side: ${lower(second.statement)}` });
    }
  } else {
    lines.push({
      speaker: lead.id,
      emotion: "hmm",
      text: `Honestly, I haven't found anything on that yet${session.webResearch ? "" : ", and without live search I can't check it against the outside world"}. Want me to look into it? Just say "check …" and I'll add it to my list.`,
    });
  }
  if (route.also && route.also !== lead.id && !lines.some((l) => l.speaker === route.also)) {
    const also = RESEARCHER_BY_ID[route.also];
    lines.push({ speaker: also.id, emotion: "think", text: `That touches my side too. I'll keep it in mind while I work.` });
  }
  return { lines };
}

// ---- The wrap-up ----------------------------------------------------------------

/** What they say when you leave for good (the research is done, or you wrapped it up). */
export const RESEARCH_GOODBYES: DraftLine[] = [
  { speaker: "business", emotion: "grin", text: "That's our report. Everything we found is on the board, with its sources." },
  { speaker: "technology", emotion: "content", text: "And we were honest about what we still don't know. That's where to look next." },
  { speaker: "problem", emotion: "content", text: "Go talk to someone who lives in this world. Come back when you want us to dig again!" },
];

/**
 * The wrap-up without the live engine: built from the team's own synthesis.
 * It doesn't reframe the idea (that needs judgement); it marks assumptions a
 * finding explicitly challenged, and carries the open questions forward.
 */
export function concludeOffline(session: ResearchSession, openAssumptions: string[]): InvestigationResult {
  const c = session.context.idea;
  const syn = session.synthesis;
  const strip = (x: string) => x.replace(/^[^:]{1,20}:\s*/, "");
  const changes = (syn?.whatChanged ?? []).map(strip).slice(0, 4);
  const challenged = new Map<string, { statement: string; verdict: "challenged"; note: string }>();
  for (const f of session.findings) {
    if (!f.challenges) continue;
    const a = openAssumptions.find((x) => similarity(x, f.challenges!) >= 0.34);
    if (a && !challenged.has(a)) challenged.set(a, { statement: a, verdict: "challenged", note: f.statement });
  }
  return {
    before: c.understanding || c.problem || c.headline,
    after: changes[0] ? `After the research: ${changes[0]}` : "The research didn't change the picture much yet; the open questions below are what matters next.",
    changes,
    newEvidence: [],
    newAssumptions: [],
    newUnknowns: (syn?.stillUnknown ?? []).slice(0, 3),
    resolvedUnknowns: [],
    newRisks: [],
    dimensionUpdates: [],
    sources: [],
    testedAssumptions: challenged.size ? [...challenged.values()] : undefined,
  };
}

