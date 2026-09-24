import { NextRequest, NextResponse } from "next/server";
import { sanitizeForExternal } from "@/lib/pii";
import { liveAsk, liveMeetingOpen, liveMeetingReply, liveMissionExtract, liveMissionSearch, researchCapabilities, type PlanItem, type SearchNotes } from "@/lib/research/live";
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
function signalFocus(focus: unknown): SignalKey[] | undefined {
  if (!Array.isArray(focus)) return undefined;
  const keys = new Set<string>(SIGNAL_SCAN.questions.map((q) => q.key));
  const out = focus.filter((k): k is SignalKey => typeof k === "string" && keys.has(k));
  return out.length ? out : undefined;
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
      /** Signal scan only: which of its questions this search covers. */
      focus?: string[];
      /** Signal scan only: search the whole web (the retry when a people-only search found nothing). */
      open?: boolean;
    }
  | {
      action: "mission_extract";
      context: ResearchContext;
      mission: ResearchMission;
      search: SearchNotes | null;
      teamSoFar: { researcherId: string; statement: string }[];
    }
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
        search: caps.web ? await liveMissionSearch(body.context, body.mission, body.teamSoFar ?? [], signalFocus(body.focus), body.open === true) : null,
      });
    case "mission_extract":
      return NextResponse.json({ ...caps, output: await liveMissionExtract(body.context, body.mission, body.search ?? null, body.teamSoFar ?? []) });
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
