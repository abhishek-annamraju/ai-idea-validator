import { NextRequest, NextResponse } from "next/server";
import { sanitizeForExternal } from "@/lib/pii";
import { liveAsk, liveMeetingOpen, liveResearchConclude, liveMeetingReply, liveMissionExtract, liveMissionSearch, liveProblemBrief, researchCapabilities, type BriefFinding, type ConcludeInput, type PlanItem, type SearchNotes } from "@/lib/research/live";
import { RESEARCHER_BY_ID, SIGNAL_SCAN, isResearcherId, type SignalKey } from "@/lib/research/team";
import type { ResearchContext, ResearchMission } from "@/lib/research/types";
import { tagUsage, withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A mission's search step can take a while; each step is its own request.
export const maxDuration = 60;

/**
 * The research team's server side. Stateless: the client sends the context it
 * holds (the idea's story, the session so far) and gets back one step — a
 * meeting turn, one mission's search notes, one mission's findings, or an
 * answer. Every string is re-scrubbed for private details before it can reach
 * the model or a search. When nothing live is configured, it says so and the
 * client runs the honest offline team instead.
 */

/** Scrub every string in a payload (ids and enums pass through unchanged). */
function scrub<T>(value: T): T {
  if (typeof value === "string") return sanitizeForExternal(value).safe as T;
  if (Array.isArray(value)) return value.map(scrub) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, /^(id|.*Id|.*Ids|status|kind|provenance|polarity|dimension|origin)$/.test(k) ? v : scrub(v)])) as T;
  }
  return value;
}

/** Only real signal-scan question keys. */
/** The wrap-up's input, bounded (it comes from the browser). */
function cleanConclude(x: unknown): ConcludeInput {
  const o = (x ?? {}) as Partial<ConcludeInput>;
  const strs = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string").map((s) => s.slice(0, 400)).slice(0, n) : []);
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 600) : undefined);
  return {
    findings: (Array.isArray(o.findings) ? o.findings : []).slice(0, 40).map((f) => ({
      researcherId: String(f?.researcherId ?? ""),
      statement: str(f?.statement) ?? "",
      kind: String(f?.kind ?? ""),
      provenance: String(f?.provenance ?? ""),
      polarity: String(f?.polarity ?? ""),
      dimension: str(f?.dimension),
      sourceTier: str(f?.sourceTier),
      quote: str(f?.quote),
      source: str(f?.source),
      challenges: str(f?.challenges),
    })),
    contradictions: strs(o.contradictions, 12),
    synthesis: o.synthesis
      ? { whatChanged: strs(o.synthesis.whatChanged, 6), contradictsIdea: strs(o.synthesis.contradictsIdea, 6), stillUnknown: strs(o.synthesis.stillUnknown, 6), biggestUnknown: str(o.synthesis.biggestUnknown) }
      : undefined,
    openAssumptions: strs(o.openAssumptions, 20),
    openUnknowns: strs(o.openUnknowns, 20),
  };
}

/** The findings Naya pulls together, bounded (they come from the browser). */
function cleanBriefFindings(x: unknown): BriefFinding[] {
  if (!Array.isArray(x)) return [];
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
  return x
    .filter((f) => f && typeof f.id === "string" && typeof f.statement === "string")
    .slice(0, 60)
    .map((f) => ({
      id: f.id.slice(0, 40),
      researcherId: String(f.researcherId ?? ""),
      statement: f.statement.slice(0, 400),
      evidenceType: str(f.evidenceType, 30),
      segment: str(f.segment, 80),
      sourceTier: str(f.sourceTier, 20),
      polarity: String(f.polarity ?? "neutral").slice(0, 20),
      kind: String(f.kind ?? "").slice(0, 20),
      quote: str(f.quote, 300),
    }));
}

function cleanQueries(q: unknown): string[] {
  return Array.isArray(q) ? q.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 200)).slice(-40) : [];
}

function cleanPlan(plan: unknown): PlanItem[] {
  if (!Array.isArray(plan)) return [];
  return plan
    .filter((m): m is PlanItem => Boolean(m) && isResearcherId((m as PlanItem).researcherId) && typeof (m as PlanItem).title === "string")
    .map((m) => ({ researcherId: m.researcherId, title: m.title.slice(0, 120), question: String(m.question ?? "").slice(0, 400) }))
    .slice(0, 12);
}

/** Which research agent is working, and which triplet(s), for the usage statistics. */
function usageFor(body: Body): { agent: string; speaker?: string } {
  const who = (ids: unknown) =>
    Array.isArray(ids) && ids.length > 1
      ? "all three"
      : Array.isArray(ids) && isResearcherId(ids[0])
        ? RESEARCHER_BY_ID[ids[0]].castId
        : undefined;
  switch (body.action) {
    case "meeting_open":
    case "meeting_reply":
      return { agent: "research:meeting", speaker: "all three" };
    case "mission_search":
      return { agent: "research:search", speaker: who(body.mission?.researcherIds) };
    case "mission_extract":
      return { agent: "research:extract", speaker: who(body.mission?.researcherIds) };
    case "conclude":
      return { agent: "research:conclude", speaker: "all three" };
    case "problem_brief":
      return { agent: "research:brief", speaker: "naya" };
    case "ask":
      return { agent: "research:ask", speaker: isResearcherId(body.route?.lead) ? RESEARCHER_BY_ID[body.route.lead].castId : undefined };
    default:
      return { agent: "research" };
  }
}

export async function GET() {
  return NextResponse.json(researchCapabilities());
}

type Body =
  | { action: "meeting_open"; context: ResearchContext; plan: PlanItem[] }
  | { action: "meeting_reply"; context: ResearchContext; text: string; plan: PlanItem[] }
  | {
      action: "mission_search";
      context: ResearchContext;
      mission: ResearchMission;
      teamSoFar: { researcherId: string; statement: string }[];
      /** Which layer of the mission's search this is (see playbook.ts). */
      layer?: string;
      /** Searches already run this session, so they aren't repeated. */
      pastQueries?: string[];
    }
  | {
      action: "mission_extract";
      context: ResearchContext;
      mission: ResearchMission;
      search: SearchNotes | null;
      teamSoFar: { researcherId: string; statement: string }[];
    }
  | { action: "conclude"; context: ResearchContext; conclude: ConcludeInput }
  | { action: "problem_brief"; context: ResearchContext; findings: BriefFinding[] }
  | {
      action: "ask";
      context: ResearchContext;
      findings: { id: string; researcherId: string; statement: string; provenance: string; sources: string[]; quote?: string }[];
      chat: { speaker: string; text: string }[];
      text: string;
      route: { lead: string; also?: string; findingId?: string };
      webResearch: boolean;
    };

async function handle(req: NextRequest) {
  let raw: Body;
  try {
    raw = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!raw?.action || !raw.context?.idea) return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  const caps = researchCapabilities();
  if (!caps.live) return NextResponse.json({ live: false, web: false });

  const body = scrub(raw);
  tagUsage({ persona: "researcher", ...usageFor(body) });
  switch (body.action) {
    case "meeting_open":
      return NextResponse.json({ ...caps, lines: await liveMeetingOpen(body.context, caps.web, cleanPlan(body.plan)) });
    case "meeting_reply":
      return NextResponse.json({ ...caps, reply: await liveMeetingReply(body.context, body.text ?? "", caps.web, cleanPlan(body.plan)) });
    case "mission_search":
      return NextResponse.json({
        ...caps,
        search: caps.web ? await liveMissionSearch(body.context, body.mission, body.teamSoFar ?? [], typeof body.layer === "string" ? body.layer : undefined, cleanQueries(body.pastQueries)) : null,
      });
    case "mission_extract":
      return NextResponse.json({ ...caps, output: await liveMissionExtract(body.context, body.mission, body.search ?? null, body.teamSoFar ?? []) });
    case "conclude":
      return NextResponse.json({ ...caps, output: await liveResearchConclude(body.context, cleanConclude(body.conclude)) });
    case "problem_brief":
      return NextResponse.json({ ...caps, brief: await liveProblemBrief(body.context, cleanBriefFindings(body.findings)) });
    case "ask": {
      const lead = isResearcherId(body.route?.lead) ? body.route.lead : "problem";
      const also = isResearcherId(body.route?.also) ? body.route.also : undefined;
      const answer = await liveAsk(body.context, body.findings ?? [], body.chat ?? [], body.text ?? "", { lead, also, findingId: body.route?.findingId }, Boolean(body.webResearch));
      return NextResponse.json({ ...caps, answer });
    }
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "research", () => handle(req));
}
