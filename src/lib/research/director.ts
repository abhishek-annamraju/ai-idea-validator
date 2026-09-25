import { uid, now } from "../id";
import type { DimensionKey, EvidenceItem, Idea, InvestigationResult, Provenance } from "../types";
import { buildResearchContext } from "./context";
import { RESEARCH_TEAM, RESEARCHER_BY_ID, SIGNAL_SCAN, isResearcherId, type ResearcherId, type SignalKey } from "./team";
import { EVIDENCE_TYPES, SOURCED_EVIDENCE_TYPES } from "./types";
import type {
  EvidenceType,
  FindingKind,
  ProblemBrief,
  ResearchEvent,
  ResearchEventType,
  ResearchFinding,
  ResearchMission,
  ResearchProgress,
  ResearchSession,
  ResearchSynthesis,
  SourceTier,
} from "./types";

/**
 * The Research Director: the pure logic that runs the team. It owns the
 * context, turns the meeting into a plan, routes work, spots duplicates,
 * ingests each mission's results as a stream of events, ranks findings by
 * information value, notices contradictions and rabbit holes, keeps the
 * synthesis current and decides what reaches the Observatory. No network, no
 * UI: engines produce MissionOutputs, the Director folds them in.
 */

// ---- Text helpers ------------------------------------------------------------

const STOP = new Set(
  "a an the and or but of to in on for with is are was were be been it its this that these those as at by from about into over than then so if not no do does did can could would should will may might have has had you your we our they their them there here what which who whom whose how why when where very more most much many some any all just also only even really still yet i me my he she his her us".split(
    " ",
  ),
);

/** The team's own stock phrasing, which says nothing about the subject (so it never links findings). */
const BOILERPLATE = new Set(
  "actually particularly really want know way imagine mind asked check outside world right now settle untested nothing seen confirm confirms open question side found word phrasing listen wild say yet look first place people involved compare note review tool use today job post describe workaround clue come conversation talking still what would".split(
    " ",
  ),
);

export function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .map((w) => w.replace(/(ing|ers|er|es|s)$/, ""))
      .filter((w) => w.length > 2 && !STOP.has(w) && !BOILERPLATE.has(w)),
  );
}

export function similarity(a: string, b: string): number {
  const A = keywords(a);
  const B = keywords(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

const isDuplicate = (a: string, b: string) => similarity(a, b) >= 0.8;

export function sharedWords(a: string, b: string): number {
  const B = keywords(b);
  return [...keywords(a)].filter((w) => B.has(w)).length;
}

// ---- Session lifecycle -------------------------------------------------------

export function createSession(idea: Idea): ResearchSession {
  const ts = now();
  return {
    id: uid("rs"),
    ideaId: idea.id,
    status: "meeting",
    createdAt: ts,
    updatedAt: ts,
    context: buildResearchContext(idea),
    meeting: [],
    chat: [],
    missions: [],
    findings: [],
    sources: [],
    contradictions: [],
    rabbitHoles: [],
    moments: [],
    events: [],
    discarded: [],
    appliedFindingIds: [],
    webResearch: false,
    topAnnounced: false,
  };
}

function event(type: ResearchEventType, text: string, extra: Partial<ResearchEvent> = {}): ResearchEvent {
  return { id: uid("rev"), type, at: now(), text, ...extra };
}

/** Which researcher a piece of text belongs to (by their cues), or null. */
export function ownerOf(text: string): ResearcherId | null {
  let best: ResearcherId | null = null;
  let bestScore = 0;
  for (const r of RESEARCH_TEAM) {
    const hits = text.match(new RegExp(r.cues.source, "gi"))?.length ?? 0;
    if (hits > bestScore) {
      best = r.id;
      bestScore = hits;
    }
  }
  return best;
}

function mission(partial: Omit<ResearchMission, "id" | "status">): ResearchMission {
  return { id: uid("mis"), status: "pending", ...partial };
}

/** Naya's missions: one per part of her brief (the challenge search runs inside each). */
function NAYA_MISSIONS(problem: string): { title: string; question: string; dimension: DimensionKey }[] {
  return [
    {
      title: "Find the tribe",
      question: `Who actually experiences "${problem}"? Which segments does the evidence show (demographic where meaningful: age, geography, income, life stage; behavioural; for B2B: role, seniority, industry, company size, geography, team structure), which feel it most intensely, which are underserved or overlooked, and does the problem differ between them?`,
      dimension: "user_need",
    },
    {
      title: "Find the pain & staying power",
      question: "Is the pain real? How often does it happen, how severe or costly is it, who's hit directly and who indirectly, and what happens when it isn't solved? Is it an occasional inconvenience or recurring, would the need come back, and is there evidence of repeat behaviour or ongoing demand?",
      dimension: "problem_severity",
    },
    {
      title: "Find the behaviour & language",
      question: "What do people actually do today (tools, products, services, manual workarounds), how much time, money or effort do they spend, what compromises do they make, and where does what they say differ from what they do? How do they describe it in their own words, and do different segments describe it differently?",
      dimension: "user_need",
    },
    {
      title: "Find the trigger & the barrier",
      question: "When does the problem become urgent: what situations or events cause it, who notices first, and what makes someone start looking for a solution? Why haven't they solved it already (awareness, trust, cost, effort, complexity, availability, habit, regulation, switching cost), and do barriers differ by segment?",
      dimension: "user_need",
    },
  ];
}

/** A hobby idea gets the same ground in two passes. */
function NAYA_LIGHT(problem: string): { title: string; question: string; dimension: DimensionKey }[] {
  return [
    {
      title: "Find the tribe & the pain",
      question: `Who actually experiences "${problem}", which segments feel it most, how often does it happen, and how much does it matter to them?`,
      dimension: "problem_severity",
    },
    {
      title: "Find the behaviour & the barrier",
      question: "What do people do about it today, in their own words, what triggers it, and what stops them from changing?",
      dimension: "user_need",
    },
  ];
}

/**
 * The plan: always the joint signal scan first, then each researcher's own
 * questions, shaped by what you asked for and by what's still untested. Anything
 * earlier research already settled is skipped, not repeated.
 */
export function planResearch(session: ResearchSession): ResearchMission[] {
  const c = session.context;
  const light = c.idea.mode === "hobby";
  const missions: ResearchMission[] = [
    mission({
      step: 0,
      researcherIds: RESEARCH_TEAM.map((r) => r.id),
      title: `${SIGNAL_SCAN.emoji} ${SIGNAL_SCAN.title}`,
      question: SIGNAL_SCAN.mission,
      why: "Everyone starts here, together: before splitting up, is this showing up in the world at all?",
      origin: "plan",
      weight: 3,
    }),
  ];

  // What you asked for comes first, with whoever owns it.
  for (const p of c.userPriorities) {
    const owner = ownerOf(p) ?? "problem";
    missions.push(
      mission({
        step: 1,
        researcherIds: [owner],
        title: `You asked: ${p.length > 70 ? `${p.slice(0, 67)}…` : p}`,
        question: p,
        why: "You asked us to look at this.",
        origin: "user",
        dimension: RESEARCHER_BY_ID[owner].dimensions[0],
        weight: 2,
      }),
    );
  }

  const base: Record<ResearcherId, { title: string; question: string; dimension: DimensionKey }[]> = {
    problem: light ? NAYA_LIGHT(c.idea.problem || c.idea.headline) : NAYA_MISSIONS(c.idea.problem || c.idea.headline),
    business: [
      {
        title: "Who already solves this",
        question: "Who already solves this (direct competitors, indirect ones, and the substitutes and workarounds nobody calls competitors), who pays today, how is it priced and sold, and how do customers find and buy it?",
        dimension: "competition",
      },
      {
        title: "What's been tried",
        question: "Who tried something like this before, and what happened to them? Where is there evidence of real commercial demand, how do solutions here reach customers, and where are the gaps?",
        dimension: "differentiation",
      },
    ],
    technology: [
      {
        title: "What it depends on",
        question: "What would this take to build and run: the technology, the data (and where it comes from), APIs, integrations and infrastructure? What does it depend on, where could it break, and what are the hidden implementation costs?",
        dimension: "technical_feasibility",
      },
      {
        title: "Real-world operation",
        question: "How does the workflow run today, and what would running this every day look like: the human involvement, reliability, operational bottlenecks, security and compliance or regulatory constraints, and what makes deploying or scaling it hard?",
        dimension: "technical_feasibility",
      },
    ],
  };

  // Untested assumptions go to whoever owns them.
  const extra = new Map<ResearcherId, string>();
  for (const a of c.assumptions) {
    const owner = ownerOf(a);
    if (owner && !extra.has(owner)) extra.set(owner, a);
  }

  for (const r of RESEARCH_TEAM) {
    // Naya's missions each cover a part of her brief, so they're all kept; the others trim for hobby ideas.
    const own = r.id === "problem" ? [...base[r.id]] : base[r.id].slice(0, light ? 1 : 2);
    const assumption = extra.get(r.id);
    if (assumption && !light) {
      own.push({
        title: "Test an assumption",
        question: `Does the evidence support this assumption: "${assumption}"?`,
        dimension: r.dimensions[0],
      });
    }
    for (const q of own) {
      missions.push(
        mission({
          step: 1,
          researcherIds: [r.id],
          title: q.title,
          question: q.question,
          why: q.title === "Test an assumption" ? "It's an untested assumption the idea leans on." : r.pitch,
          origin: "plan",
          dimension: q.dimension,
          weight: 1,
        }),
      );
    }
  }

  // Last: Naya pulls the people-and-problem picture together from everything found (no new searches).
  missions.push(
    mission({
      step: 2,
      researcherIds: ["problem"],
      task: "problem_brief",
      title: "Naya pulls it together",
      question: "Who has this problem, how much do they care, and what does their behaviour tell us, segment by segment?",
      why: "Everything the team found about the people and the problem, in one picture: what the evidence supports, what contradicts it, and what's still unknown.",
      origin: "plan",
      dimension: "user_need",
      weight: 1,
    }),
  );

  // Don't redo what earlier research already covered, or what you've asked twice.
  const seen: string[] = [];
  for (const m of missions) {
    if (m.task) continue;
    const earlier = c.previousResearch.find((f) => similarity(f.statement, m.question) >= 0.85);
    const twice = seen.find((q) => isDuplicate(q, m.question));
    if (m.step > 0 && (earlier || twice)) {
      m.status = "skipped";
      m.skippedBecause = earlier ? "Earlier research already covered this." : "Same question as another mission.";
    }
    seen.push(m.question);
  }
  return missions;
}

/** Titles of the plan's items (the joint scan can't be dropped: everyone starts there). */
export function droppablePlan(plan: ResearchMission[]): ResearchMission[] {
  // Naya's pull-together isn't a search to drop; it just follows whatever the team found.
  return plan.filter((m) => m.step > 0 && !m.task && m.status !== "skipped");
}

/**
 * After the meeting: fold in what you added, drop what you asked them to leave
 * out, and get going.
 */
export function startResearch(session: ResearchSession, priorities: string[], skip: string[] = []): ResearchSession {
  const s: ResearchSession = {
    ...session,
    status: "researching",
    context: { ...session.context, userPriorities: priorities.filter(Boolean) },
    updatedAt: now(),
  };
  const drop = new Set(skip.map((t) => t.trim().toLowerCase()));
  s.missions = planResearch(s).map((m) =>
    m.step > 0 && m.origin === "plan" && m.status === "pending" && drop.has(m.title.toLowerCase())
      ? { ...m, status: "skipped", skippedBecause: "You asked us to leave this out." }
      : m,
  );
  s.events = [...s.events, event("RESEARCH_STARTED", "The team started investigating.")];
  return s;
}

export function nextMission(session: ResearchSession): ResearchMission | undefined {
  if (session.status !== "researching" || session.paused) return undefined;
  // Step 0 first, then your questions, then everything else in plan order.
  return [...session.missions]
    .filter((m) => m.status === "pending")
    .sort((a, b) => a.step - b.step || rank(a) - rank(b))[0];
}

const rank = (m: ResearchMission) => (m.origin === "user" ? 0 : m.origin === "rabbit_hole" ? 1 : 2);

export function markMissionRunning(session: ResearchSession, missionId: string): ResearchSession {
  const m = session.missions.find((x) => x.id === missionId);
  if (!m) return session;
  const who = m.researcherIds.length > 1 ? "The whole team" : RESEARCHER_BY_ID[m.researcherIds[0]].name;
  return {
    ...session,
    missions: session.missions.map((x) => (x.id === missionId ? { ...x, status: "running", startedAt: now() } : x)),
    events: [...session.events, event("RESEARCH_MISSION_STARTED", `${who}: ${m.title}`, { missionId, researcherId: m.researcherIds[0] })],
    updatedAt: now(),
  };
}

/** "Pause your research, I have some queries": nothing new starts until you resume. */
export function pauseResearch(s: ResearchSession): ResearchSession {
  if (s.paused || s.status !== "researching") return s;
  return { ...s, paused: true, pauseReason: "user", events: [...s.events, event("RESEARCH_PROGRESS", "You paused the research to ask questions.")], updatedAt: now() };
}

export function resumeResearch(s: ResearchSession): ResearchSession {
  if (!s.paused) return s;
  return { ...s, paused: false, pauseReason: undefined, events: [...s.events, event("RESEARCH_PROGRESS", "The team picked the research back up.")], updatedAt: now() };
}

/**
 * "Retry the scan": at the signal-scan checkpoint, throw away what the scan
 * produced (its findings, and anything tied only to them) and run it again.
 * It comes back to the same checkpoint when it's done.
 */
export function retrySignalScan(s: ResearchSession): ResearchSession {
  const scan = s.missions.find((m) => m.step === 0);
  if (!scan || scan.status !== "done" || s.status !== "researching" || s.pauseReason !== "signal_scan") return s;
  const gone = new Set(s.findings.filter((f) => f.missionId === scan.id).map((f) => f.id));
  const findings = s.findings.filter((f) => !gone.has(f.id)).map((f) => ({ ...f, relatedFindingIds: f.relatedFindingIds.filter((id) => !gone.has(id)) }));
  const cited = new Set(findings.flatMap((f) => f.sourceIds));
  const next: ResearchSession = {
    ...s,
    paused: false,
    pauseReason: undefined,
    missions: s.missions.map((m) =>
      m.id === scan.id ? { ...m, status: "pending", startedAt: undefined, doneAt: undefined, queries: undefined, searchIssue: undefined, skippedBecause: undefined } : m,
    ),
    findings,
    sources: s.sources.filter((src) => src.missionId !== scan.id || cited.has(src.id)),
    contradictions: s.contradictions.filter((c) => !c.findingIds.some((id) => gone.has(id))),
    moments: s.moments.filter((mo) => !mo.findingIds.some((id) => gone.has(id))),
    events: [...s.events, event("RESEARCH_PROGRESS", "You asked the team to run the signal scan again.")],
    updatedAt: now(),
  };
  return { ...next, synthesis: synthesize(next) };
}

/**
 * Roughly how long until they're done, from how long their missions have
 * actually taken so far (per unit of mission weight). Before any mission has
 * finished it uses `fallbackPerWeightMs`, which depends on the engine (live web
 * search is much slower than reasoning alone). Null when there's nothing left.
 */
export function estimateRemainingMs(s: ResearchSession, fallbackPerWeightMs: number, at = now()): number | null {
  if (s.status !== "researching") return null;
  const done = s.missions.filter((m) => m.status === "done" && m.startedAt != null && m.doneAt != null);
  const doneWeight = done.reduce((n, m) => n + m.weight, 0);
  const perWeight = doneWeight ? done.reduce((n, m) => n + (m.doneAt! - m.startedAt!), 0) / doneWeight : fallbackPerWeightMs;
  const pending = s.missions.filter((m) => m.status === "pending").reduce((n, m) => n + m.weight, 0);
  const running = s.missions
    .filter((m) => m.status === "running")
    .reduce((n, m) => n + Math.max(perWeight * m.weight * 0.15, perWeight * m.weight - (at - (m.startedAt ?? at))), 0);
  if (!pending && !running) return null;
  return pending * perWeight + running;
}

/** "About 4 min left", in words. */
export function formatRemaining(ms: number | null): string {
  if (ms === null) return "Finishing up…";
  if (ms < 60_000) return "Less than a minute left";
  const min = Math.round(ms / 60_000);
  return min >= 60 ? `About ${Math.round(min / 60)} h left` : `About ${min} min left`;
}

/** A reload mid-mission leaves it "running": put it back in the queue. */
export function resumeInterrupted(session: ResearchSession): ResearchSession {
  if (!session.missions.some((m) => m.status === "running")) return session;
  return { ...session, missions: session.missions.map((m) => (m.status === "running" ? { ...m, status: "pending" } : m)) };
}

// ---- Ingesting a mission's results -------------------------------------------

/** What an engine (live or offline) hands back for one mission. */
export interface MissionOutput {
  findings: DraftFinding[];
  sources: { title: string; url?: string; quotes?: string[] }[];
  /** Researchers talking among themselves about what they found. */
  moments: { lines: { researcherId: string; text: string; emotion?: string }[]; aboutFindings: number[] }[];
  rabbitHole?: { researcherId: string; title: string; why: string; question: string; valuable: boolean };
  queries?: string[];
  /** A real web search happened for this mission. */
  webResearch: boolean;
  /** The web search was attempted but failed or found nothing citable (shown on the board, honestly). */
  searchIssue?: string;
  /** Naya's people-and-problem brief (the "pulls it together" mission). */
  brief?: ProblemBrief;
}

export interface DraftFinding {
  researcherId: string;
  statement: string;
  detail?: string;
  kind: string;
  provenance: string;
  polarity: string;
  dimension?: string;
  /** Indexes into MissionOutput.sources. */
  sourceIndexes: number[];
  /** Verbatim excerpt from a cited source backing a sourced finding. */
  quote?: string;
  confidence: string;
  surprising?: boolean;
  challenges?: string;
  signal?: string;
  sourceTier?: string;
  evidenceType?: string;
  segment?: string;
}

const KINDS: FindingKind[] = ["signal", "pattern", "competitor", "substitute", "money", "dependency", "risk", "gap", "lead", "unknown"];
const PROVENANCES: Provenance[] = ["fact", "source", "user_statement", "ai_inference", "assumption", "simulated", "unknown"];
const DIMENSION_KEYS: DimensionKey[] = [
  "problem_severity",
  "user_need",
  "willingness_to_pay",
  "competition",
  "differentiation",
  "technical_feasibility",
  "economics",
  "market_opportunity",
  "regulatory_risk",
  "evidence_quality",
];
const SIGNAL_KEYS = SIGNAL_SCAN.questions.map((q) => q.key) as SignalKey[];
const SOURCE_TIERS: SourceTier[] = ["primary", "secondary", "community", "low"];
const NUMBERISH = /\d|%|\$|€|£|\b(million|billion|thousand|percent)\b/i;

function pickOne<T extends string>(allowed: readonly T[], v: string | undefined, fallback: T): T {
  const x = (v ?? "").trim().toLowerCase() as T;
  return allowed.includes(x) ? x : fallback;
}

/**
 * Evidence discipline, enforced whatever the engine said: a claim is only
 * "fact"/"source" with a real source behind it; unsourced numbers, named
 * competitors and prices are dropped (never guessed); everything else unsourced
 * is at most the team's inference.
 */
export function disciplineFinding(
  d: DraftFinding,
  sourceIds: string[],
): { ok: true; finding: Omit<ResearchFinding, "id" | "missionId" | "relatedFindingIds" | "createdAt"> } | { ok: false; reason: string } {
  const statement = (d.statement ?? "").trim();
  if (!statement) return { ok: false, reason: "empty" };
  const researcherId: ResearcherId = isResearcherId(d.researcherId) ? d.researcherId : "problem";
  const kind = pickOne(KINDS, d.kind, "lead");
  let provenance = pickOne(PROVENANCES, d.provenance, "ai_inference");
  const sourced = sourceIds.length > 0;
  if (!sourced) {
    // (Your own words can contain numbers; the team's unsourced claims can't.)
    if (provenance !== "user_statement" && provenance !== "assumption" && NUMBERISH.test(statement)) return { ok: false, reason: "A number with no source behind it." };
    if (kind === "competitor" || kind === "substitute" || kind === "money")
      return { ok: false, reason: "A named company or price with no source behind it." };
    if (provenance === "fact" || provenance === "source") provenance = "ai_inference";
    // A research team never presents a simulated voice as research.
    if (provenance === "simulated") provenance = "ai_inference";
  } else if (provenance !== "fact" && provenance !== "source" && provenance !== "unknown") {
    provenance = "source";
  }
  return {
    ok: true,
    finding: {
      researcherId,
      statement,
      detail: d.detail?.trim() || undefined,
      kind,
      provenance,
      polarity: pickOne(["supporting", "contradictory", "neutral"] as const, d.polarity, "neutral"),
      dimension: DIMENSION_KEYS.includes(d.dimension as DimensionKey) ? (d.dimension as DimensionKey) : RESEARCHER_BY_ID[researcherId].dimensions[0],
      sourceIds,
      confidence: pickOne(["low", "medium", "high"] as const, d.confidence, sourced ? "medium" : "low"),
      surprising: Boolean(d.surprising),
      challenges: d.challenges?.trim() || undefined,
      signal: SIGNAL_KEYS.includes(d.signal as SignalKey) ? (d.signal as SignalKey) : undefined,
      quote: sourced ? d.quote?.trim() || undefined : undefined,
      sourceTier: sourced && (SOURCE_TIERS as string[]).includes(d.sourceTier ?? "") ? (d.sourceTier as SourceTier) : undefined,
      evidenceType: evidenceTypeFor(d.evidenceType, provenance, sourced),
      segment: d.segment?.trim().slice(0, 80) || undefined,
    },
  };
}

/**
 * What kind of evidence a finding is. Anything claiming to be established
 * about people (a demographic fact, a behaviour pattern, research evidence)
 * needs a source behind it; without one it's the team's inference.
 */
export function evidenceTypeFor(raw: string | undefined, provenance: Provenance, sourced: boolean): EvidenceType | undefined {
  const t = (raw ?? "").trim().toLowerCase() as EvidenceType;
  if ((EVIDENCE_TYPES as readonly string[]).includes(t)) {
    if (SOURCED_EVIDENCE_TYPES.includes(t) && !sourced) return "ai_inference";
    if (!SOURCED_EVIDENCE_TYPES.includes(t) && sourced) return "research_evidence";
    return t;
  }
  if (!raw) return undefined;
  if (sourced) return "research_evidence";
  return provenance === "user_statement" ? "user_statement" : provenance === "assumption" ? "assumption" : provenance === "unknown" ? "unknown" : "ai_inference";
}

function eventTypeFor(f: ResearchFinding): ResearchEventType {
  return f.kind === "pattern" || f.kind === "signal" ? "RESEARCH_PATTERN_FOUND" : "RESEARCH_FINDING_CREATED";
}

/** Fold one mission's results into the session, emitting events as it goes. */
export function ingestMission(session: ResearchSession, missionId: string, out: MissionOutput): ResearchSession {
  const m = session.missions.find((x) => x.id === missionId);
  if (!m) return session;
  const ts = now();
  const s: ResearchSession = {
    ...session,
    missions: session.missions.map((x) =>
      x.id === missionId ? { ...x, status: "done", doneAt: ts, queries: out.queries?.slice(0, 6), searchIssue: out.searchIssue } : x,
    ),
    problemBrief: out.brief ?? session.problemBrief,
    findings: [...session.findings],
    sources: [...session.sources],
    contradictions: [...session.contradictions],
    rabbitHoles: [...session.rabbitHoles],
    moments: [...session.moments],
    events: [...session.events],
    discarded: [...session.discarded],
    webResearch: session.webResearch || out.webResearch,
    updatedAt: ts,
  };
  // Finishing a rabbit-hole mission closes that rabbit hole.
  if (m.origin === "rabbit_hole") {
    s.rabbitHoles = s.rabbitHoles.map((r) => (r.status === "investigating" && r.question === m.question ? { ...r, status: "done" } : r));
  }

  // Sources (deduplicated by URL).
  const sourceIdByIndex: string[] = [];
  let newSources = 0;
  out.sources.forEach((src, i) => {
    const existing = src.url ? s.sources.find((x) => x.url === src.url) : undefined;
    if (existing) {
      sourceIdByIndex[i] = existing.id;
      return;
    }
    const id = uid("src");
    s.sources.push({ id, title: src.title || src.url || "Source", url: src.url, missionId, quotes: src.quotes });
    sourceIdByIndex[i] = id;
    newSources++;
  });
  if (newSources) s.events.push(event("RESEARCH_SOURCE_FOUND", `${newSources} new source${newSources > 1 ? "s" : ""} found.`, { missionId }));

  // Findings: disciplined, deduplicated, linked.
  const created: ResearchFinding[] = [];
  const idByDraftIndex: (string | undefined)[] = [];
  out.findings.forEach((d, i) => {
    const srcIds = (d.sourceIndexes ?? []).map((k) => sourceIdByIndex[k]).filter(Boolean);
    const checked = disciplineFinding(d, [...new Set(srcIds)]);
    const who: ResearcherId = isResearcherId(d.researcherId) ? d.researcherId : m.researcherIds[0];
    if (!checked.ok) {
      if (checked.reason !== "empty") s.discarded.push({ statement: d.statement, reason: checked.reason, researcherId: who });
      return;
    }
    const dup =
      s.findings.find((f) => isDuplicate(f.statement, checked.finding.statement)) ??
      s.context.previousResearch.find((f) => isDuplicate(f.statement, checked.finding.statement));
    if (dup) {
      s.discarded.push({ statement: checked.finding.statement, reason: "Already known.", researcherId: who });
      if ("id" in dup) idByDraftIndex[i] = dup.id;
      return;
    }
    const priority = s.context.userPriorities.find((p) => similarity(p, checked.finding.statement) >= 0.34);
    const f: ResearchFinding = {
      ...checked.finding,
      id: uid("fnd"),
      missionId,
      relatedFindingIds: [],
      answersPriority: priority,
      createdAt: ts,
    };
    s.findings.push(f);
    created.push(f);
    idByDraftIndex[i] = f.id;
  });

  // Cross-domain links: a finding from one researcher that echoes another's.
  for (const f of created) {
    for (const g of s.findings) {
      if (g.id === f.id || g.researcherId === f.researcherId) continue;
      if (similarity(f.statement, g.statement) >= 0.34 && sharedWords(f.statement, g.statement) >= 2) {
        f.relatedFindingIds = [...new Set([...f.relatedFindingIds, g.id])];
        g.relatedFindingIds = [...new Set([...g.relatedFindingIds, f.id])];
      }
    }
  }

  // Contradictions: same part of the idea, evidence pulling opposite ways.
  for (const f of created) {
    if (f.polarity === "neutral" || !f.dimension) continue;
    const other = s.findings.find(
      (g) => g.id !== f.id && g.dimension === f.dimension && g.polarity !== "neutral" && g.polarity !== f.polarity,
    );
    if (other && !s.contradictions.some((c) => c.findingIds.includes(f.id) && c.findingIds.includes(other.id))) {
      const summary = `Conflicting evidence on ${f.dimension.replace(/_/g, " ")}: "${other.statement}" vs. "${f.statement}"`;
      s.contradictions.push({ id: uid("rc"), findingIds: [other.id, f.id], summary, createdAt: ts });
      s.events.push(
        event("RESEARCH_CONTRADICTION_FOUND", `Your team found conflicting evidence about ${f.dimension.replace(/_/g, " ")}.`, {
          findingId: f.id,
          researcherId: f.researcherId,
          notify: true,
        }),
      );
    }
  }

  // Events for what they found (only material ones notify).
  const byValue = [...created].sort((a, b) => informationValue(b, s) - informationValue(a, s));
  for (const f of created) {
    const r = RESEARCHER_BY_ID[f.researcherId];
    s.events.push(
      event(eventTypeFor(f), `${r.name}: ${f.statement}`, {
        findingId: f.id,
        researcherId: f.researcherId,
        missionId,
        notify: f === byValue[0] && informationValue(f, s) >= MATERIAL,
      }),
    );
  }

  // The team talking it through (only when it's about something they found).
  for (const mo of out.moments) {
    const lines = mo.lines
      .filter((l) => isResearcherId(l.researcherId) && l.text.trim())
      .map((l) => ({ researcherId: l.researcherId as ResearcherId, text: l.text.trim(), emotion: l.emotion }));
    const findingIds = mo.aboutFindings.map((i) => idByDraftIndex[i]).filter(Boolean) as string[];
    if (lines.length >= 2) s.moments.push({ id: uid("tm"), lines: lines.slice(0, 4), findingIds, createdAt: ts });
  }

  // A rabbit hole: something off-plan that could change the idea.
  const rh = out.rabbitHole;
  if (rh && rh.title.trim() && !s.rabbitHoles.some((x) => isDuplicate(x.title, rh.title))) {
    const researcherId: ResearcherId = isResearcherId(rh.researcherId) ? rh.researcherId : m.researcherIds[0];
    s.rabbitHoles.push({
      id: uid("rh"),
      researcherId,
      title: rh.title.trim(),
      why: rh.why.trim(),
      question: rh.question.trim() || rh.title.trim(),
      status: "open",
      recommended: Boolean(rh.valuable),
      createdAt: ts,
    });
    s.events.push(
      event("RESEARCH_RABBIT_HOLE_FOUND", `${RESEARCHER_BY_ID[researcherId].name} found a rabbit hole: ${rh.title.trim()}`, {
        researcherId,
        missionId,
        notify: true,
      }),
    );
  }

  const p = progress(s);
  s.events.push(event("RESEARCH_PROGRESS", p.milestone, { missionId }));

  if (!s.topAnnounced && meaningfulFindings(s).length >= 6) {
    s.topAnnounced = true;
    s.events.push(event("TOP_FINDINGS_READY", "Your team's top 6 findings are ready.", { notify: true }));
  }

  s.synthesis = synthesize(s);
  s.events.push(event("RESEARCH_SYNTHESIS_UPDATED", "The team updated its picture of the idea."));

  if (s.status === "complete") {
    // Already wrapped up: a mission that was still running just adds what it found.
  } else if (isComplete(s)) {
    s.status = "complete";
    s.events.push(
      event("RESEARCH_COMPLETED", `Your investigation produced ${meaningfulFindings(s).length} meaningful findings.`, { notify: true }),
    );
  } else if (m.step === 0 && s.status === "researching") {
    // A checkpoint: they stop after the signal scan so you can read it, and go on when you say so.
    s.paused = true;
    s.pauseReason = "signal_scan";
    const covered = progress(s).signalsCovered.length;
    s.chat = [
      ...s.chat,
      {
        id: uid("tl"),
        speaker: "problem",
        emotion: "content",
        text: `That's the signal scan done: ${covered} of ${SIGNAL_SCAN.questions.length} questions have something on them. Have a read, ask us anything about it, and tell us when to keep going. Then we split up.`,
        createdAt: ts,
      },
    ];
    s.events.push(event("SIGNAL_SCAN_READY", "The signal scan is in. The team is waiting for your go-ahead.", { notify: true, missionId: m.id }));
  }
  return s;
}

/**
 * The finding a signal-scan card shows for one question: the best evidence
 * first (a source with the person's own words), then any other sourced
 * finding, then the team's reasoning, and a "still digging" gap last.
 */
export function bestScanFinding(findings: ResearchFinding[], key: SignalKey): ResearchFinding | undefined {
  const rank = (f: ResearchFinding) => (f.kind === "gap" ? 3 : f.sourceIds.length ? (f.quote ? 0 : 1) : 2);
  return findings.filter((f) => f.signal === key).sort((a, b) => rank(a) - rank(b))[0];
}

/** A mission that failed outright: note it honestly, move on. */
export function failMission(session: ResearchSession, missionId: string, reason: string): ResearchSession {
  const s = ingestMission(session, missionId, { findings: [], sources: [], moments: [], webResearch: false });
  return { ...s, missions: s.missions.map((m) => (m.id === missionId ? { ...m, skippedBecause: reason } : m)) };
}

// ---- Value, progress, completion ---------------------------------------------

/** Above this, a finding is worth interrupting you for. */
const MATERIAL = 5;

/**
 * Information value: how much a finding should change what you believe.
 * Surprises, challenges to assumptions, contradictions, sourced evidence and
 * answers to what you asked rank high; open leads rank low.
 */
export function informationValue(f: ResearchFinding, s: ResearchSession): number {
  let v = 1;
  if (f.provenance === "source" || f.provenance === "fact") v += 2.5;
  if (f.challenges) v += 3;
  if (f.surprising) v += 2;
  if (f.polarity === "contradictory") v += 1.5;
  if (s.contradictions.some((c) => c.findingIds.includes(f.id))) v += 2;
  if (f.answersPriority) v += 2;
  if (f.kind === "gap" || f.kind === "risk" || f.kind === "dependency") v += 1;
  if (f.kind === "lead") v -= 1;
  if (f.relatedFindingIds.length) v += 0.5 * Math.min(2, f.relatedFindingIds.length);
  const known = s.context.whatIKnow.find((w) => w.dimension === f.dimension);
  if (known && (known.state === "unknown" || known.state === "contradictory")) v += 1;
  v += f.confidence === "high" ? 1 : f.confidence === "medium" ? 0.5 : 0;
  return v;
}

/** Findings that say something (open leads don't count toward "meaningful"). */
export function meaningfulFindings(s: ResearchSession): ResearchFinding[] {
  return s.findings.filter((f) => f.kind !== "lead");
}

/** The six most informative findings so far — not two per researcher, not a report outline. */
export function topFindings(s: ResearchSession, n = 6): ResearchFinding[] {
  const ranked = [...s.findings].sort((a, b) => informationValue(b, s) - informationValue(a, s) || a.createdAt - b.createdAt);
  const out: ResearchFinding[] = [];
  const perResearcher: Record<string, number> = {};
  for (const f of ranked) {
    // Keep it from being one voice, unless one voice genuinely found everything.
    if ((perResearcher[f.researcherId] ?? 0) >= 3 && ranked.length > n + 2) continue;
    out.push(f);
    perResearcher[f.researcherId] = (perResearcher[f.researcherId] ?? 0) + 1;
    if (out.length === n) break;
  }
  return out;
}

export function progress(s: ResearchSession): ResearchProgress {
  const counted = s.missions.filter((m) => m.status !== "skipped");
  const total = counted.reduce((n, m) => n + m.weight, 0) || 1;
  const done = counted.filter((m) => m.status === "done").reduce((n, m) => n + m.weight, 0);
  const pct = Math.round((done / total) * 100);
  const signalsCovered = [...new Set(s.findings.map((f) => f.signal).filter(Boolean))] as SignalKey[];
  const running = s.missions.find((m) => m.status === "running");
  const scanDone = s.missions.some((m) => m.step === 0 && m.status === "done");
  let milestone: string;
  if (s.status === "complete") milestone = `Investigation complete: ${meaningfulFindings(s).length} meaningful findings.`;
  else if (s.paused && s.pauseReason === "signal_scan") milestone = "Signal scan done. Have a read, then tell them to keep going.";
  else if (s.paused) milestone = running ? `Paused for your questions (${RESEARCHER_BY_ID[running.researcherIds[0]].name} is finishing what's in her hands).` : "Paused for your questions.";
  else if (!scanDone) milestone = signalsCovered.length ? "Scout signal emerging…" : "The team is scanning for signal together…";
  else if (s.contradictions.length && pct >= 80) milestone = "The team is reconciling conflicting evidence…";
  else if (running) milestone = `${running.researcherIds.length > 1 ? "The team" : RESEARCHER_BY_ID[running.researcherIds[0]].name}: ${running.title}`;
  else milestone = `${plural(meaningfulFindings(s).length, "finding")} so far.`;
  return {
    pct,
    milestone,
    missionsDone: counted.filter((m) => m.status === "done").length,
    missionsTotal: counted.length,
    signalsCovered,
  };
}

/**
 * Done isn't "every search ran": it's every mission done, no rabbit hole being
 * chased, and nothing left that more of the same would materially improve.
 */
export function isComplete(s: ResearchSession): boolean {
  if (s.status !== "researching") return s.status === "complete";
  if (s.missions.some((m) => m.status === "pending" || m.status === "running")) return false;
  if (s.rabbitHoles.some((r) => r.status === "investigating")) return false;
  return true;
}

// ---- Synthesis & next step ---------------------------------------------------

export function synthesize(s: ResearchSession): ResearchSynthesis {
  const top = topFindings(s);
  const name = (id: ResearcherId) => RESEARCHER_BY_ID[id].name;
  const whatChanged = top
    .filter((f) => f.kind !== "unknown" && f.kind !== "lead")
    .slice(0, 4)
    .map((f) => `${name(f.researcherId)}: ${f.statement}`);
  const contradictsIdea = [
    ...s.findings.filter((f) => f.polarity === "contradictory").map((f) => f.statement),
    ...s.contradictions.map((c) => c.summary),
  ].slice(0, 5);
  const unknownFindings = s.findings.filter((f) => f.kind === "unknown").sort((a, b) => informationValue(b, s) - informationValue(a, s));
  const stillUnknown = [...unknownFindings.map((f) => f.statement), ...s.context.unknowns]
    .filter((x, i, xs) => xs.findIndex((y) => isDuplicate(x, y)) === i)
    .slice(0, 5);
  return {
    topFindingIds: top.map((f) => f.id),
    whatChanged,
    contradictsIdea,
    stillUnknown,
    biggestUnknown: stillUnknown[0],
    nextBest: nextBestInvestigation(s),
    updatedAt: now(),
  };
}

/** The most useful next move, given what the team found (never a verdict). */
export function nextBestInvestigation(s: ResearchSession): ResearchSynthesis["nextBest"] {
  const open = s.rabbitHoles.find((r) => r.status === "open" && r.recommended);
  if (open) return { label: "Investigate the rabbit hole", reason: `${RESEARCHER_BY_ID[open.researcherId].name} thinks "${open.title}" could change the idea.` };
  const onDemand = s.findings.find((f) => f.polarity === "contradictory" && (f.dimension === "user_need" || f.dimension === "problem_severity" || f.dimension === "willingness_to_pay"));
  if (onDemand) return { label: "Talk to a customer", personaId: "end_user", reason: "The evidence on whether people want this pulls both ways. Only the people themselves can settle it." };
  const tech = s.findings.find((f) => f.researcherId === "technology" && (f.kind === "dependency" || f.kind === "risk"));
  if (tech) return { label: "Talk to your potential cofounder", personaId: "cofounder", reason: `Vera found something that needs a builder's eye: ${tech.statement}` };
  if (!s.webResearch) return { label: "Run an experiment", personaId: "experiment_designer", reason: "Without live research the biggest questions are still open. The cheapest real test beats more guessing." };
  return { label: "Talk to a customer", personaId: "end_user", reason: "The research points at who to talk to. Hearing it from them is the next level of evidence." };
}

// ---- Steering: your requests, rabbit holes, more research --------------------

/** You redirect the team: whoever owns it takes it on as a new mission. */
export function addUserMission(s: ResearchSession, question: string, researcherId?: ResearcherId): ResearchSession {
  const owner = researcherId ?? ownerOf(question) ?? "problem";
  const m = mission({
    step: 1,
    researcherIds: [owner],
    title: `You asked: ${question.length > 70 ? `${question.slice(0, 67)}…` : question}`,
    question,
    why: "You asked us to look at this.",
    origin: "user",
    dimension: RESEARCHER_BY_ID[owner].dimensions[0],
    weight: 2,
  });
  return {
    ...s,
    status: "researching",
    context: { ...s.context, userPriorities: [...s.context.userPriorities, question] },
    missions: [...s.missions, m],
    updatedAt: now(),
  };
}

export function investigateRabbitHole(s: ResearchSession, rabbitHoleId: string): ResearchSession {
  const rh = s.rabbitHoles.find((r) => r.id === rabbitHoleId);
  if (!rh || rh.status === "investigating" || rh.status === "done") return s;
  const m = mission({
    step: 2,
    researcherIds: [rh.researcherId],
    title: `🕳️ ${rh.title}`,
    question: rh.question,
    why: rh.why,
    origin: "rabbit_hole",
    dimension: RESEARCHER_BY_ID[rh.researcherId].dimensions[0],
    weight: 2,
  });
  return {
    ...s,
    status: "researching",
    rabbitHoles: s.rabbitHoles.map((r) => (r.id === rabbitHoleId ? { ...r, status: "investigating" } : r)),
    missions: [...s.missions, m],
    updatedAt: now(),
  };
}

export function postponeRabbitHole(s: ResearchSession, rabbitHoleId: string): ResearchSession {
  return { ...s, rabbitHoles: s.rabbitHoles.map((r) => (r.id === rabbitHoleId ? { ...r, status: "later" } : r)), updatedAt: now() };
}

/**
 * "Wrap up now": whatever hasn't started is left out, and the investigation
 * ends here (a mission already running finishes and adds what it found).
 */
export function wrapUpResearch(s: ResearchSession): ResearchSession {
  if (s.status !== "researching") return s;
  const next: ResearchSession = {
    ...s,
    status: "complete",
    paused: false,
    pauseReason: undefined,
    missions: s.missions.map((m) => (m.status === "pending" ? { ...m, status: "skipped", skippedBecause: WRAPPED_UP_EARLY } : m)),
    rabbitHoles: s.rabbitHoles.map((r) => (r.status === "investigating" ? { ...r, status: "later" } : r)),
    events: [...s.events, event("RESEARCH_PROGRESS", "You wrapped up the research.")],
    updatedAt: now(),
  };
  return { ...next, synthesis: synthesize(next) };
}

export const WRAPPED_UP_EARLY = "You wrapped up early.";

/** The wrap-up is done: you've seen what changed (and updated the idea, or not). */
export function markConcluded(s: ResearchSession, applied: boolean): ResearchSession {
  return { ...s, concluded: { at: now(), applied }, updatedAt: now() };
}

/** Keep going: the biggest remaining unknowns become the next round. */
export function continueResearch(s: ResearchSession): ResearchSession {
  const questions = (s.synthesis?.stillUnknown ?? s.context.unknowns).slice(0, 3);
  const asked = new Set(s.missions.map((m) => m.question));
  const fresh = questions
    .filter((q) => !asked.has(q))
    .map((q) => {
      const owner = ownerOf(q) ?? "problem";
      return mission({
        step: 2,
        researcherIds: [owner],
        title: "Follow-up",
        question: q,
        why: "Still one of the biggest unknowns.",
        origin: "follow_up",
        dimension: RESEARCHER_BY_ID[owner].dimensions[0],
        weight: 1,
      });
    });
  if (!fresh.length) return s;
  return { ...s, status: "researching", concluded: undefined, missions: [...s.missions, ...fresh], updatedAt: now() };
}

// ---- Talking to the team -----------------------------------------------------

/**
 * Who answers. "@Aarini" always wins; "why did you say that" goes to whoever
 * said it; otherwise the question goes to whoever owns its subject, and a
 * question that spans two beats brings the second one in.
 */
export function routeQuestion(
  text: string,
  s: Pick<ResearchSession, "chat" | "findings">,
): { lead: ResearcherId; also?: ResearcherId; findingId?: string } {
  const t = text.toLowerCase();
  const named = RESEARCH_TEAM.filter((r) => new RegExp(`(^|[^a-z])@?${r.name.toLowerCase()}\\b`).test(t));
  if (named.length) return { lead: named[0].id, also: named[1]?.id };

  // "Why did you say that?" — whoever's finding it is.
  const referenced = [...s.findings]
    .map((f) => ({ f, score: similarity(text, f.statement) }))
    .sort((a, b) => b.score - a.score)[0];
  if (referenced && referenced.score >= 0.5) return { lead: referenced.f.researcherId, findingId: referenced.f.id };
  if (/\b(why did you|what do you mean|you said|that finding|say that)\b/.test(t)) {
    const last = [...s.chat].reverse().find((l) => l.speaker !== "user");
    if (last && last.speaker !== "user") return { lead: last.speaker };
  }

  const scores = RESEARCH_TEAM.map((r) => ({ id: r.id, n: t.match(new RegExp(r.cues.source, "gi"))?.length ?? 0 })).sort(
    (a, b) => b.n - a.n,
  );
  if (!scores[0].n) return { lead: "problem" };
  return { lead: scores[0].id, also: scores[1].n && scores[1].n >= scores[0].n - 1 ? scores[1].id : undefined };
}

/** Is this a request to look into something (vs. a question about what they found)? */
export function isResearchRequest(text: string): boolean {
  return /\b(can you|could you|please|also)?\s*(check|look into|find out|investigate|dig into|research|look at|see if|what about)\b/i.test(text);
}

// ---- The Observatory ------------------------------------------------------------

/** Status lines for a researcher's beat, for the live tiles. */
export function domainStatus(s: ResearchSession, id: ResearcherId): { headline: string; lines: string[]; active: boolean } {
  const r = RESEARCHER_BY_ID[id];
  const mine = s.findings.filter((f) => f.researcherId === id);
  const running = s.missions.find((m) => m.status === "running" && m.researcherIds.includes(id));
  const idle = s.status === "complete";
  const activity = running ? r.activities[(s.missions.indexOf(running) + mine.length) % r.activities.length] : undefined;
  const lines: string[] = [];
  const counts: Partial<Record<FindingKind, number>> = {};
  for (const f of mine) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
  if (id === "business" && (counts.competitor || counts.substitute))
    lines.push(`${(counts.competitor ?? 0) + (counts.substitute ?? 0)} competitors & substitutes found`);
  if (id === "problem" && (counts.pattern || counts.signal)) lines.push(`${(counts.pattern ?? 0) + (counts.signal ?? 0)} patterns in how people describe it`);
  if (id === "technology" && (counts.dependency || counts.risk)) lines.push(`${(counts.dependency ?? 0) + (counts.risk ?? 0)} dependencies & risks traced`);
  const latest = [...mine].sort((a, b) => informationValue(b, s) - informationValue(a, s))[0];
  if (latest) lines.push(latest.statement);
  return {
    headline: idle
      ? mine.length
        ? plural(mine.length, "finding")
        : "Nothing new here"
      : activity
        ? `${activity}…`
        : mine.length
          ? `${plural(mine.length, "finding")} so far`
          : "Investigating…",
    lines: lines.slice(0, 2),
    active: Boolean(running),
  };
}

const PROVENANCE_FOR_EVIDENCE: Record<Provenance, Provenance> = {
  fact: "fact",
  source: "source",
  user_statement: "user_statement",
  ai_inference: "ai_inference",
  assumption: "assumption",
  simulated: "ai_inference",
  customer_perspective: "ai_inference",
  hypothesis: "hypothesis",
  legal_question: "legal_question",
  financial_assumption: "financial_assumption",
  unknown: "unknown",
};

/**
 * What reaches the Observatory: each finding not yet applied becomes evidence
 * (with its source), open questions and risks — through the same evidence
 * engine as conversations, so "What I know so far" updates live.
 */
export function observatoryUpdate(s: ResearchSession): { result: InvestigationResult; findingIds: string[] } | null {
  const fresh = s.findings.filter((f) => !s.appliedFindingIds.includes(f.id));
  if (!fresh.length) return null;
  const sourcesOf = (f: ResearchFinding) =>
    f.sourceIds.map((id) => s.sources.find((x) => x.id === id)).filter(Boolean).map((src) => ({ title: src!.title, url: src!.url }));
  const sourceOf = (f: ResearchFinding) => sourcesOf(f)[0];
  const evidence: EvidenceItem[] = fresh
    .filter((f) => f.kind !== "unknown" && f.kind !== "lead")
    .map((f) => ({
      id: uid("ev"),
      statement: f.statement,
      provenance: PROVENANCE_FOR_EVIDENCE[f.provenance],
      polarity: f.polarity,
      dimension: f.dimension,
      personaId: "researcher",
      source: sourceOf(f),
      moreSources: sourcesOf(f).length > 1 ? sourcesOf(f).slice(1) : undefined,
      sourceTier: f.sourceTier,
      quote: f.quote,
      createdAt: f.createdAt,
    }));
  return {
    findingIds: fresh.map((f) => f.id),
    result: {
      before: "",
      after: "",
      changes: [],
      newEvidence: evidence,
      newAssumptions: [],
      newUnknowns: fresh.filter((f) => f.kind === "unknown").map((f) => f.statement),
      resolvedUnknowns: [],
      newRisks: fresh
        .filter((f) => f.kind === "risk" || f.kind === "dependency")
        .map((f) => ({ statement: f.statement, severity: f.confidence === "high" ? ("high" as const) : ("medium" as const) })),
      dimensionUpdates: [],
      sources: fresh.flatMap(sourcesOf),
    },
  };
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
