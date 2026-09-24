import { PROVENANCE_LABELS } from "../types";
import { isResearchRequest, ownerOf, routeQuestion, similarity, type DraftFinding, type MissionOutput } from "./director";
import { RESEARCH_TEAM, RESEARCHER_BY_ID, type ResearcherId } from "./team";
import type { ResearchContext, ResearchMission, ResearchSession } from "./types";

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

const short = (t: string, n = 70) => {
  const x = t.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  return x.length > n ? `${x.slice(0, n - 1).trim()}…` : x;
};
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

// ---- The meeting ----------------------------------------------------------------

export function meetingOpen(c: ResearchContext, webResearch: boolean): DraftLine[] {
  const talked = c.conversations.length
    ? `Okay. I've gone through everything, including your chats with ${c.conversations.map((x) => x.with).join(" and ")}.`
    : "Okay. I've gone through everything you've written down so far.";
  const pain = c.idea.problem ? lower(short(c.idea.problem, 80)) : "this problem";
  const depends = c.idea.solution ? ` — especially what ${lower(short(c.idea.solution, 60))} quietly depends on` : "";
  const lines: DraftLine[] = [
    { speaker: "problem", emotion: "listen", text: `${talked} What I want to understand is the people: is ${pain} painful enough that they'd actually change what they do?` },
    { speaker: "business", emotion: "grin", text: "And I'll follow the money. The obvious competitors first — then the ones nobody calls competitors." },
    { speaker: "technology", emotion: "think", text: `I'm going to try to break it${depends}. If it survives, I'll believe it.` },
  ];
  if (!webResearch) {
    lines.push({
      speaker: "technology",
      emotion: "hmm",
      text: "One thing up front: our live web search isn't switched on right now. So we only work from what you've told us, and anything we can't check stays an open question. No guessing.",
    });
  }
  lines.push(
    { speaker: "problem", emotion: "idea", text: RESEARCH_TEAM[0].askUser },
    { speaker: "business", emotion: "explain", text: RESEARCH_TEAM[1].askUser },
    { speaker: "technology", emotion: "tablet", text: RESEARCH_TEAM[2].askUser },
  );
  return lines;
}

/** Your answer in the meeting → what you want looked at (empty if "go ahead"). */
export function prioritiesFrom(text: string): string[] {
  const t = text.trim();
  if (!t || /^(no|nope|nothing( specific)?|all good|go ahead|sounds good|looks good|go for it|not really)[.! ]*$/i.test(t)) return [];
  return t
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 8)
    .slice(0, 4);
}

export function meetingReply(c: ResearchContext, priorities: string[], webResearch: boolean): DraftLine[] {
  const lines: DraftLine[] = [];
  const acknowledged = new Set<ResearcherId>();
  for (const p of priorities) {
    const owner = ownerOf(p) ?? "problem";
    if (acknowledged.has(owner)) continue;
    acknowledged.add(owner);
    const ack: Record<ResearcherId, DraftLine> = {
      problem: { speaker: "problem", emotion: "determined", text: `Good. I'll look at "${short(p, 60)}" through what people actually do, not just what they say.` },
      business: { speaker: "business", emotion: "grin", text: `Good point. I'll trace "${short(p, 60)}" properly — who's actually paying, not just who sounds interested.` },
      technology: { speaker: "technology", emotion: "think", text: `And I'll check "${short(p, 60)}". That's exactly the kind of assumption I like to try to break early.` },
    };
    lines.push(ack[owner]);
  }
  if (!priorities.length) lines.push({ speaker: "problem", emotion: "listen", text: "That's fine. We'll follow the evidence and tell you when something turns up." });
  lines.push(
    { speaker: "problem", emotion: "think", text: "I'll start with how people describe the problem in their own words, and work backward from the pain." },
    { speaker: "business", emotion: "explain", text: "I'll map who already solves it — and what they charge, if anyone says." },
    { speaker: "technology", emotion: "tablet", text: "I'll go after the technical assumptions first and see where it breaks." },
  );
  if (!webResearch && priorities.length) {
    lines.push({ speaker: "business", emotion: "hmm", text: "Without live search we can't check the outside world yet, so what we can't verify stays an open question. We won't guess." });
  }
  lines.push({ speaker: "problem", emotion: "content", text: "Alright. Give us a little while." });
  void c;
  return lines;
}

// ---- Missions ---------------------------------------------------------------------

const SETTLE: Record<ResearcherId, string> = {
  problem: "a handful of conversations with people who have this problem, asking what they did the last time it happened",
  business: "a real list of what people use today (spreadsheets and doing nothing included) and what they pay for it, from sources we can cite",
  technology: "where the data would come from, who owns it, and what it takes to connect to the systems people already use",
};

/** What would settle each planned question (so every mission leaves a distinct, useful lead). */
const SETTLE_MISSION: Record<string, string> = {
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

export function runMissionOffline(session: ResearchSession, m: ResearchMission): MissionOutput {
  const c = session.context;
  return m.step === 0 ? signalScan(c) : ownMission(session, m);
}

function signalScan(c: ResearchContext): MissionOutput {
  const findings: DraftFinding[] = [
    {
      researcherId: "problem",
      statement: "We can't yet say who's talking about this in the wider world: live web research is off, so nobody has looked beyond your notes.",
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
      statement: `${m.title} What would settle it: ${SETTLE_MISSION[m.title] ?? SETTLE[who]}.`,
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
