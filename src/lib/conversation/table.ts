/**
 * The Investor Team's table: the pieces shared by the live and offline engines
 * (and the client). What they track is kept honest here: a "fact" only stays a
 * fact with a source behind it, nothing else is ever promoted to one.
 */
import { uid, now } from "../id";
import { TEAM, TEAM_IDS, isTeamId, laneOf, type TeamId } from "../investorTeam";
import { NOTE_KINDS, NOTE_PROVENANCE, type BusinessCase, type ChatMessage, type EvidenceItem, type InvestigationResult, type NoteKind, type Source, type TableNote } from "../types";

/** A raw note from the model (or the offline engine), made safe to keep. */
export function normalizeNotes(
  raw: { kind: string; text: string; by: string }[],
  opts: { sources?: Source[]; existing?: TableNote[] } = {},
): TableNote[] {
  const seen = new Set((opts.existing ?? []).map((n) => key(n.text)));
  const out: TableNote[] = [];
  for (const r of raw) {
    const text = r.text?.trim().replace(/\s+/g, " ");
    if (!text || text.length < 6) continue;
    let kind = (NOTE_KINDS as string[]).includes(r.kind?.trim().toLowerCase()) ? (r.kind.trim().toLowerCase() as NoteKind) : "assumption";
    // A fact needs a source found this turn; otherwise it's somebody's inference.
    if (kind === "fact" && !opts.sources?.length) kind = "inference";
    const k = key(text);
    // Something already on the napkin keeps its category; only a sourced fact may move it.
    if (seen.has(k) && !(kind === "fact" && opts.sources?.length)) continue;
    seen.add(k);
    const by = r.by?.trim().toLowerCase();
    out.push({
      id: uid("tn"),
      kind,
      text: text.slice(0, 300),
      by: isTeamId(by) ? by : "you",
      ...(kind === "fact" && opts.sources?.length ? { sources: opts.sources.slice(0, 3) } : {}),
      createdAt: now(),
    });
  }
  return out.slice(0, 5);
}

const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Turns since each of them last spoke (counting your turns). */
export function silenceOf(messages: ChatMessage[]): Record<TeamId, number> {
  const out = Object.fromEntries(TEAM_IDS.map((id) => [id, 0])) as Record<TeamId, number>;
  const spoke = new Set<string>();
  for (const m of [...messages].reverse()) {
    if (m.role === "persona" && m.speaker) spoke.add(m.speaker);
    if (m.role === "user") for (const id of TEAM_IDS) if (!spoke.has(id)) out[id] += 1;
  }
  return out;
}

/**
 * A nudge, never a rotation: if someone's been quiet a while and the point on
 * the table touches their lane, they come in. Everyone else stays free to
 * listen.
 */
export function quietNudge(messages: ChatMessage[]): string {
  const userTurns = messages.filter((m) => m.role === "user").length;
  if (userTurns < 3) return "";
  const quiet = silenceOf(messages);
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const lanes = laneOf(lastUser);
  const who = TEAM_IDS.filter((id) => quiet[id] >= 4).sort((a, b) => Number(lanes.includes(b)) - Number(lanes.includes(a)) || quiet[b] - quiet[a]);
  if (!who.length) return "";
  const t = TEAM[who[0]];
  return `[A nudge, not a rule: ${t.name} hasn't said much for a while. If what's on the table touches ${t.lane.toLowerCase()} (${t.helpsWith[0]}), ${t.name} comes in this turn; otherwise leave them listening.]`;
}

/**
 * Hold the model to the table's rules: at most five short lines, and not all
 * four talking unless what you said genuinely crosses disciplines.
 */
export function trimSpeakers(lines: ChatMessage[], lastUserText: string): ChatMessage[] {
  const capped = lines.slice(0, 5);
  const speakers = [...new Set(capped.map((l) => l.speaker))];
  if (speakers.length < 4 || laneOf(lastUserText).length >= 3) return capped;
  const keep = new Set(speakers.slice(0, 3));
  return capped.filter((l) => keep.has(l.speaker));
}

/** The napkin, for the model: what's tracked so far and the pitch as it stands. */
export function napkinText(notes: TableNote[], pitch: string): string {
  const lines = notes.slice(-24).map((n) => `- [${n.kind}] ${n.text} (${n.by === "you" ? "you" : TEAM[n.by as TeamId]?.name ?? n.by})${n.sources?.length ? ` [source: ${n.sources[0].title}]` : ""}`);
  return [
    "[THE NAPKIN — what the table has tracked so far (shared memory; don't repeat it back, build on it):",
    pitch ? `Pitch as it stands: "${pitch}"` : "Pitch: not written yet.",
    lines.length ? lines.join("\n") : "- nothing tracked yet",
    "]",
  ].join("\n");
}

/** Fold what the table tracked into the wrap-up, honestly labelled. */
export function withTableNotes(r: InvestigationResult, notes: TableNote[], personaId: string): InvestigationResult {
  const has = (xs: string[], t: string) => xs.some((x) => key(x) === key(t));
  const assumptions = [...r.newAssumptions];
  const unknowns = [...r.newUnknowns];
  for (const n of notes) {
    if ((n.kind === "financial_assumption" || n.kind === "assumption") && !has(assumptions, n.text) && assumptions.length < 8) assumptions.push(n.text);
    if ((n.kind === "legal_question" || n.kind === "unknown") && !has(unknowns, n.text) && unknowns.length < 8) unknowns.push(n.text);
  }
  const sourced: EvidenceItem[] = notes
    .filter((n) => n.kind === "fact" && n.sources?.length)
    .filter((n) => !r.newEvidence.some((e) => key(e.statement) === key(n.text)))
    .slice(0, 4)
    .map((n) => ({
      id: uid("ev"),
      statement: n.text,
      provenance: NOTE_PROVENANCE.fact,
      polarity: "neutral" as const,
      dimension: n.by === "clara" ? ("regulatory_risk" as const) : n.by === "daniel" ? ("economics" as const) : ("market_opportunity" as const),
      personaId,
      source: n.sources![0],
      createdAt: now(),
    }));
  const sources = [...r.sources];
  for (const n of notes) for (const s of n.sources ?? []) if (!sources.some((x) => x.url && x.url === s.url)) sources.push(s);
  return { ...r, newAssumptions: assumptions, newUnknowns: unknowns, newEvidence: [...r.newEvidence, ...sourced], sources };
}

const list = (xs: unknown, n = 4): string[] =>
  Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()).slice(0, n) : [];
const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");

/** What we can honestly say we believe when nothing in the conversation was backed by evidence. */
export const NOTHING_BACKED = "Nothing evidence-backed yet beyond what you've told us.";

/**
 * A Business Case Snapshot from the model, clamped and tidied. "What we now
 * believe" only keeps conclusions when there was evidence to back them;
 * sourced notes go into what's known.
 */
export function normalizeBusinessCase(
  b: Partial<BusinessCase> | undefined,
  pitch: string,
  opts: { notes?: TableNote[]; hasEvidence?: boolean } = {},
): BusinessCase | undefined {
  if (!b) return undefined;
  const sourced = (opts.notes ?? []).filter((n) => n.kind === "fact" && n.sources?.length);
  const evidence = Boolean(opts.hasEvidence) || sourced.length > 0;
  const known = [...list(b.market?.known), ...sourced.filter((n) => n.by !== "clara").map((n) => `${n.text} (${n.sources![0].title})`)];
  const constraints = [...list(b.legal?.constraints), ...sourced.filter((n) => n.by === "clara").map((n) => `${n.text} (${n.sources![0].title})`)];
  const believe = evidence ? list(b.believe) : [];
  const out: BusinessCase = {
    thesis: str(b.thesis) || pitch,
    targetCustomer: str(b.targetCustomer),
    valueProposition: str(b.valueProposition),
    businessModel: str(b.businessModel),
    gtm: str(b.gtm),
    market: { known: [...new Set(known)].slice(0, 4), estimates: list(b.market?.estimates), unknowns: list(b.market?.unknowns) },
    economics: list(b.economics, 5),
    competition: str(b.competition),
    legal: { constraints: [...new Set(constraints)].slice(0, 4), toVerify: list(b.legal?.toVerify) },
    keyAssumptions: list(b.keyAssumptions, 5),
    contradictions: list(b.contradictions),
    biggestRisks: list(b.biggestRisks, 3),
    believe: believe.length ? believe : [NOTHING_BACKED],
    dontKnow: list(b.dontKnow, 5),
    nextExperiments: list(b.nextExperiments, 4),
    pitch: str(b.pitch) || pitch,
  };
  const empty = !out.thesis && !out.keyAssumptions?.length && !out.nextExperiments?.length && !out.pitch;
  return empty ? undefined : out;
}

/** The headline of a snapshot (new or older shape), for the Observatory and other personas. */
export function caseHighlights(bc: BusinessCase): { thesis: string; customer: string; assumption: string; risk: string; experiment: string } {
  return {
    thesis: bc.thesis || bc.pitch || "",
    customer: bc.targetCustomer || "",
    assumption: bc.keyAssumptions?.[0] || bc.biggestAssumption || "",
    risk: bc.biggestRisks?.[0] || bc.biggestRisk || "",
    experiment: bc.nextExperiments?.[0] || bc.nextTest || "",
  };
}
