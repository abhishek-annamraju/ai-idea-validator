"use client";

import { redactPii } from "../pii";
import { usageHeaders, type UsageTag } from "../usageTags";
import { droppablePlan, meaningfulFindings, routeQuestion, type MissionOutput } from "./director";
import { answerOffline, concludeOffline, LEAVING_LINES, meetingOpen, meetingReply, offlineProblemBrief, planFeedback, runMissionOffline, type DraftLine, type TeamAnswer } from "./fallback";
import type { ConcludeInput, PlanItem, SearchNotes } from "./live";
import { mergeSearchNotes } from "./mergeSearch";
import { missionLayerIds } from "./playbook";
import type { ProblemBrief, ResearchContext, ResearchMission, ResearchSession } from "./types";
import type { Idea, InvestigationResult } from "../types";

/**
 * The browser's side of the research team: every step asks the server (live
 * Claude, with web search when enabled) and falls back to the honest offline
 * team on anything else. User text is redacted before it leaves the device.
 */

const ENDPOINT = "/api/research/team";

export interface Capabilities {
  live: boolean;
  web: boolean;
}

let caps: Promise<Capabilities> | null = null;
export function researchCapabilities(): Promise<Capabilities> {
  caps ??= fetch(ENDPOINT)
    .then((r) => (r.ok ? r.json() : { live: false, web: false }))
    .then((d: Partial<Capabilities>) => ({ live: Boolean(d.live), web: Boolean(d.web) }))
    .catch(() => ({ live: false, web: false }));
  return caps;
}

function safeContext(c: ResearchContext): ResearchContext {
  return {
    ...c,
    idea: { ...c.idea, pitch: redactPii(c.idea.pitch).redacted },
    userPriorities: c.userPriorities.map((p) => redactPii(p).redacted),
  };
}

/** `tag`: which idea and research session a call is for (the runner works on ideas other than the one on screen). */
async function post<T>(body: Record<string, unknown>, tag: UsageTag): Promise<T | null> {
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", ...usageHeaders(tag) },
      body: JSON.stringify(body),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The plan as the meeting talks about it (what each triplet will do; the joint scan is implied). */
function planItems(plan: ResearchMission[]): PlanItem[] {
  return droppablePlan(plan).map((m) => ({ researcherId: m.researcherIds[0], title: m.title, question: m.question }));
}

/** Their opening: what they understood, the plan, and one question (any changes?). */
export async function openMeeting(session: ResearchSession, plan: ResearchMission[]): Promise<DraftLine[]> {
  const { live, web } = await researchCapabilities();
  if (live) {
    const res = await post<{ lines: DraftLine[] | null }>({ action: "meeting_open", context: safeContext(session.context), plan: planItems(plan) }, tagOf(session));
    if (res?.lines?.length) return res.lines;
  }
  await sleep(900);
  return meetingOpen(session.context, web, plan);
}

export interface PlanReply {
  lines: DraftLine[];
  priorities: string[];
  skip: string[];
}

/** Your answer to "any changes?": what they add, what they drop, and how they leave you. */
export async function replyInMeeting(session: ResearchSession, text: string, plan: ResearchMission[]): Promise<PlanReply> {
  const { live, web } = await researchCapabilities();
  const said = redactPii(text).redacted;
  if (live && said.trim()) {
    const res = await post<{ reply: PlanReply | null }>({
      action: "meeting_reply",
      context: safeContext(session.context),
      text: said,
      plan: planItems(plan),
    }, tagOf(session));
    if (res?.reply?.lines.length) return { ...res.reply, lines: [...res.reply.lines, ...LEAVING_LINES] };
  }
  await sleep(1100);
  const feedback = planFeedback(said, plan);
  return { lines: meetingReply(session.context, feedback, web, plan), ...feedback };
}

function tagOf(session: ResearchSession): UsageTag {
  return { ideaId: session.ideaId, sessionId: session.id, persona: "researcher", ideaTitle: session.context.idea.headline };
}

function teamSoFar(session: ResearchSession) {
  return session.findings.slice(-20).map((f) => ({ researcherId: f.researcherId, statement: f.statement }));
}

/** One mission, by the internal workers: search (if web research is on), then extraction. */
export async function runMission(session: ResearchSession, mission: ResearchMission): Promise<MissionOutput> {
  const { live, web } = await researchCapabilities();
  if (mission.task === "problem_brief") return runProblemBrief(session, mission, live);
  if (live) {
    const context = safeContext(session.context);
    let search: SearchNotes | null = null;
    let searchIssue: string | undefined;
    if (web) {
      const pastQueries = session.missions.flatMap((x) => x.queries ?? []).slice(-40);
      const searchLayer = async (layer: string) => {
        const res = await post<{ search: SearchNotes | null }>(
          { action: "mission_search", context, mission, teamSoFar: teamSoFar(session), layer, pastQueries },
          tagOf(session),
        );
        // No answer at all usually means the server hit its time limit mid-search.
        return res ? (res.search ?? null) : null;
      };
      // One complete search in layers that run side by side (the open web AND where people talk), each its own request.
      const parts = await Promise.all(missionLayerIds(mission).map(searchLayer));
      search = mergeSearchNotes(parts);
      searchIssue = search?.failed ?? (!search ? "the web search didn't come back (the server probably hit its time limit)" : undefined);
      if (!search) search = { notes: "", sources: [], queries: [], consulted: [], failed: searchIssue };
      if (!searchIssue && !search.sources.length) searchIssue = "the web search found nothing it could cite";
    }
    const extract = () =>
      post<{ output: MissionOutput | null }>({ action: "mission_extract", context, mission, search, teamSoFar: teamSoFar(session) }, tagOf(session));
    // The write-up is its own request: if it fails, one more try (the search results are still here).
    let res = await extract();
    if (!res?.output) res = await extract();
    if (res?.output) return { ...res.output, searchIssue };
    if (web) {
      // The live engine is on but the write-up didn't come back: say that, not "web research is off".
      const why = search?.sources.length
        ? "the search found sources, but writing up the findings failed this time"
        : `the web search didn't give us anything to work from (${searchIssue ?? "no answer"})`;
      return { ...runMissionOffline(session, mission, why), searchIssue: why };
    }
  }
  // Offline, the team still takes a moment per mission so progress reads as work, not a flash.
  await sleep(mission.step === 0 ? 7000 : mission.origin === "user" ? 5000 : 3600 + Math.random() * 1400);
  return runMissionOffline(session, mission);
}

/** Naya pulls the people-and-problem picture together from what the team found (no new searches). */
async function runProblemBrief(session: ResearchSession, mission: ResearchMission, live: boolean): Promise<MissionOutput> {
  const brief = live ? await liveBrief(session) : null;
  if (brief) return { findings: [], sources: [], moments: [], webResearch: false, brief };
  if (!live) await sleep(2500);
  return runMissionOffline(session, mission);
}

/** Her brief for a session that ended early: live when possible, otherwise from the findings as they stand. */
export async function pullTogether(session: ResearchSession): Promise<ProblemBrief> {
  const { live } = await researchCapabilities();
  return (live && (await liveBrief(session))) || offlineProblemBrief(session);
}

async function liveBrief(session: ResearchSession): Promise<ProblemBrief | null> {
  {
    const findings = session.findings
      .filter((f) => f.researcherId === "problem" || f.signal === "tribe" || f.signal === "words" || f.segment)
      .slice(-60)
      .map((f) => ({
        id: f.id,
        researcherId: f.researcherId,
        statement: f.statement,
        evidenceType: f.evidenceType,
        segment: f.segment,
        sourceTier: f.sourceTier,
        polarity: f.polarity,
        kind: f.kind,
        quote: f.quote,
      }));
    const res = findings.length
      ? await post<{ brief: Omit<ProblemBrief, "createdAt"> | null }>({ action: "problem_brief", context: safeContext(session.context), findings }, tagOf(session))
      : null;
    return res?.brief ? { ...res.brief, createdAt: Date.now() } : null;
  }
}

export async function askTeam(session: ResearchSession, text: string): Promise<TeamAnswer> {
  const { live } = await researchCapabilities();
  const said = redactPii(text).redacted;
  if (live) {
    const route = routeQuestion(said, session);
    const res = await post<{ answer: TeamAnswer | null }>({
      action: "ask",
      context: safeContext(session.context),
      findings: session.findings.map((f) => ({
        id: f.id,
        researcherId: f.researcherId,
        statement: f.statement,
        provenance: f.provenance,
        sources: f.sourceIds.map((id) => session.sources.find((s) => s.id === id)?.title ?? "").filter(Boolean),
        quote: f.quote,
      })),
      chat: session.chat.map((l) => ({ speaker: l.speaker, text: l.text })),
      text: said,
      route,
      webResearch: session.webResearch,
    }, tagOf(session));
    if (res?.answer?.lines.length) return res.answer;
  }
  await sleep(1200);
  return answerOffline(session, said);
}

/**
 * The wrap-up: what the research changed about the idea (before/after, a
 * reframing where the evidence calls for it, assumptions tested, questions
 * answered), for you to accept or not.
 */
export async function concludeResearch(session: ResearchSession, idea: Idea): Promise<InvestigationResult> {
  const openAssumptions = idea.assumptions.filter((a) => !a.tested).map((a) => a.statement);
  const openUnknowns = idea.unknowns.filter((u) => !u.resolved).map((u) => u.question);
  const { live } = await researchCapabilities();
  if (live) {
    const host = (url?: string) => {
      try {
        return url ? new URL(url).hostname.replace(/^www\./, "") : undefined;
      } catch {
        return undefined;
      }
    };
    const input: ConcludeInput = {
      findings: meaningfulFindings(session).map((f) => ({
        researcherId: f.researcherId,
        statement: f.statement,
        kind: f.kind,
        provenance: f.provenance,
        polarity: f.polarity,
        dimension: f.dimension,
        sourceTier: f.sourceTier,
        quote: f.quote,
        source: host(session.sources.find((x) => x.id === f.sourceIds[0])?.url),
        challenges: f.challenges,
      })),
      contradictions: session.contradictions.map((c) => c.summary),
      synthesis: session.synthesis
        ? { whatChanged: session.synthesis.whatChanged, contradictsIdea: session.synthesis.contradictsIdea, stillUnknown: session.synthesis.stillUnknown, biggestUnknown: session.synthesis.biggestUnknown }
        : undefined,
      openAssumptions,
      openUnknowns,
    };
    const res = await post<{ output: InvestigationResult | null }>({ action: "conclude", context: safeContext(session.context), conclude: input }, tagOf(session));
    if (res?.output) return res.output;
  }
  return concludeOffline(session, openAssumptions);
}

