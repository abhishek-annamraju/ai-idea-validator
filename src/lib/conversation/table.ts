/**
 * The Investor Team's table: the pieces shared by the live and offline engines
 * (and the client). What they track is kept honest here: a "fact" only stays a
 * fact with a source behind it, nothing else is ever promoted to one.
 */
import { uid, now } from "../id";
import { TEAM, TEAM_IDS, laneOf } from "../investorTeam";
import { DUO, DUO_IDS, THESIS_KEYS, duoLaneOf } from "../cofounders";
import {
  NOTE_KINDS,
  NOTE_PROVENANCE,
  type BusinessCase,
  type ChatMessage,
  type DimensionKey,
  type EvidenceItem,
  type FounderSnapshot,
  type FounderThesis,
  type FounderUnknown,
  type InvestigationResult,
  type NoteKind,
  type Source,
  type TableNote,
} from "../types";

/** Who's at a table: the Investor Team's four, or the two Potential Cofounders. */
export interface Roster {
  ids: string[];
  name: (id: string) => string;
  /** Whose lane(s) what you said is in, most relevant first. */
  lanes: (text: string) => string[];
  /** The line that nudges someone quiet back in. */
  nudge: (id: string) => string;
  /** At most this many different people per turn (unless it crosses lanes). */
  maxSpeakers: number;
  /** The most lines in one turn. */
  maxLines: number;
  /** Which dimension a sourced note from this person speaks to. */
  dimensionOf: (by: string) => DimensionKey;
  /** What the thesis is called on the napkin. */
  pitchLabel: string;
}

export const INVESTOR_ROSTER: Roster = {
  ids: TEAM_IDS,
  name: (id) => TEAM[id as keyof typeof TEAM]?.name ?? id,
  lanes: (t) => laneOf(t),
  nudge: (id) => {
    const t = TEAM[id as keyof typeof TEAM];
    return `${t.lane.toLowerCase()} (${t.helpsWith[0]})`;
  },
  maxSpeakers: 3,
  maxLines: 5,
  dimensionOf: (by) => (by === "clara" ? "regulatory_risk" : by === "daniel" ? "economics" : "market_opportunity"),
  pitchLabel: "Pitch",
};

export const DUO_ROSTER: Roster = {
  ids: DUO_IDS,
  name: (id) => DUO[id as keyof typeof DUO]?.name ?? id,
  lanes: (t) => duoLaneOf(t),
  nudge: (id) => `"${DUO[id as keyof typeof DUO].coreQuestion}"`,
  maxSpeakers: 2,
  maxLines: 4,
  dimensionOf: (by) => (by === "arin" ? "technical_feasibility" : "economics"),
  pitchLabel: "Founder thesis",
};

/** A raw note from the model (or the offline engine), made safe to keep. */
export function normalizeNotes(
  raw: { kind: string; text: string; by: string }[],
  opts: { sources?: Source[]; existing?: TableNote[]; ids?: string[] } = {},
): TableNote[] {
  const ids = opts.ids ?? TEAM_IDS;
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
      by: ids.includes(by) ? by : "you",
      ...(kind === "fact" && opts.sources?.length ? { sources: opts.sources.slice(0, 3) } : {}),
      createdAt: now(),
    });
  }
  return out.slice(0, 5);
}

/** Clip to n characters at a word boundary, with an ellipsis: napkin text stays a line, not a paragraph. */
export function brief(t: string, n: number): string {
  const x = t.trim().replace(/\s+/g, " ");
  if (x.length <= n) return x;
  const cut = x.slice(0, n - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > n * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.—-]+$/, "")}…`;
}

const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Turns since each of them last spoke (counting your turns). */
export function silenceOf(messages: ChatMessage[], ids: string[] = TEAM_IDS): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  const spoke = new Set<string>();
  for (const m of [...messages].reverse()) {
    if (m.role === "persona" && m.speaker) spoke.add(m.speaker);
    if (m.role === "user") for (const id of ids) if (!spoke.has(id)) out[id] += 1;
  }
  return out;
}

/**
 * A nudge, never a rotation: if someone's been quiet a while and the point on
 * the table touches their lane, they come in. Everyone else stays free to
 * listen.
 */
export function quietNudge(messages: ChatMessage[], roster: Roster = INVESTOR_ROSTER): string {
  const userTurns = messages.filter((m) => m.role === "user").length;
  if (userTurns < 3) return "";
  const quiet = silenceOf(messages, roster.ids);
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const lanes = roster.lanes(lastUser);
  const who = roster.ids.filter((id) => quiet[id] >= 4).sort((a, b) => Number(lanes.includes(b)) - Number(lanes.includes(a)) || quiet[b] - quiet[a]);
  if (!who.length) return "";
  const name = roster.name(who[0]);
  return `[A nudge, not a rule: ${name} hasn't said much for a while. If what's on the table touches ${roster.nudge(who[0])}, ${name} comes in this turn; otherwise leave them listening.]`;
}

/**
 * Hold the model to the table's rules: at most five short lines, and not all
 * four talking unless what you said genuinely crosses disciplines.
 */
export function trimSpeakers(lines: ChatMessage[], lastUserText: string, roster: Roster = INVESTOR_ROSTER): ChatMessage[] {
  const capped = lines.slice(0, roster.maxLines);
  const speakers = [...new Set(capped.map((l) => l.speaker))];
  if (speakers.length <= roster.maxSpeakers || roster.lanes(lastUserText).length >= 3) return capped;
  const keep = new Set(speakers.slice(0, roster.maxSpeakers));
  return capped.filter((l) => keep.has(l.speaker));
}

/** The napkin, for the model: what's tracked so far and the pitch as it stands. */
export function napkinText(notes: TableNote[], pitch: string, roster: Roster = INVESTOR_ROSTER, extra: { unknowns?: FounderUnknown[]; thesis?: FounderThesis } = {}): string {
  const lines = notes.slice(-24).map((n) => `- [${n.kind}] ${n.text} (${n.by === "you" ? "you" : roster.name(n.by)})${n.sources?.length ? ` [source: ${n.sources[0].title}]` : ""}`);
  const thesis = Object.entries(extra.thesis ?? {}).filter(([, v]) => v);
  const unknowns = (extra.unknowns ?? []).filter((u) => u.status === "open");
  return [
    "[THE NAPKIN — what's been tracked so far (shared memory; don't repeat it back, build on it):",
    pitch ? `${roster.pitchLabel} as it stands: "${pitch}"` : `${roster.pitchLabel}: not written yet.`,
    thesis.length ? `Founder thesis so far:\n${thesis.map(([k, v]) => `- ${k}: ${v}`).join("\n")}` : "",
    unknowns.length ? `Open founder unknowns:\n${unknowns.map((u) => `- ${u.question} (belief: ${u.belief || "?"}; confidence ${u.confidence}; next test: ${u.nextTest || "?"})`).join("\n")}` : "",
    lines.length ? lines.join("\n") : "- nothing tracked yet",
    "]",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Fold what the table tracked into the wrap-up, honestly labelled. */
export function withTableNotes(r: InvestigationResult, notes: TableNote[], personaId: string, roster: Roster = INVESTOR_ROSTER): InvestigationResult {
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
      dimension: roster.dimensionOf(n.by),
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

// ---- The Potential Cofounders: founder unknowns, the founder thesis, the snapshot ----

const CONFIDENCE = ["low", "some", "fair"] as const;

/** Founder unknowns from the model or the offline engine, merged into those already open (matched by question). */
export function mergeUnknowns(
  existing: FounderUnknown[],
  raw: { question: string; why?: string; evidence?: string; belief?: string; confidence?: string; changeMind?: string; nextTest?: string; by?: string; answered?: boolean }[],
): { all: FounderUnknown[]; changed: FounderUnknown[] } {
  const all = existing.map((u) => ({ ...u }));
  const changed: FounderUnknown[] = [];
  for (const r of raw) {
    const question = r.question?.trim() ? brief(r.question, 160) : "";
    if (!question || question.length < 8) continue;
    const c = r.confidence?.trim().toLowerCase();
    const confidence = (CONFIDENCE as readonly string[]).includes(c ?? "") ? (c as FounderUnknown["confidence"]) : undefined;
    const by = r.by?.trim().toLowerCase() ?? "";
    const patch = {
      ...(r.why?.trim() ? { why: brief(r.why, 140) } : {}),
      ...(r.evidence?.trim() ? { evidence: brief(r.evidence, 140) } : {}),
      ...(r.belief?.trim() ? { belief: brief(r.belief, 140) } : {}),
      ...(confidence ? { confidence } : {}),
      ...(r.changeMind?.trim() ? { changeMind: brief(r.changeMind, 140) } : {}),
      ...(r.nextTest?.trim() ? { nextTest: brief(r.nextTest, 140) } : {}),
      ...(r.answered ? { status: "answered" as const } : {}),
    };
    const at = all.findIndex((u) => key(u.question) === key(question));
    if (at >= 0) {
      all[at] = { ...all[at], ...patch };
      changed.push(all[at]);
    } else if (all.filter((u) => u.status === "open").length < 10) {
      const u: FounderUnknown = {
        id: uid("fu"),
        question,
        why: "",
        evidence: "",
        belief: "",
        confidence: "low",
        changeMind: "",
        nextTest: "",
        by: DUO_IDS.includes(by as (typeof DUO_IDS)[number]) ? by : "you",
        status: "open",
        createdAt: now(),
        ...patch,
      };
      all.push(u);
      changed.push(u);
    }
  }
  return { all, changed };
}

/** Thesis fields from the model: known fields only, trimmed; empty ones ignored. */
export function cleanThesis(raw: { field: string; value: string }[] | undefined): FounderThesis {
  const out: FounderThesis = {};
  for (const r of raw ?? []) {
    const f = r.field?.trim() as keyof FounderThesis;
    const v = r.value?.trim();
    if (v && (THESIS_KEYS as string[]).includes(f)) out[f] = brief(v, 120);
  }
  return out;
}

/** The Founder Readiness Snapshot, clamped. "What we currently believe" holds only what evidence backs. */
export function normalizeFounderSnapshot(
  s: Partial<FounderSnapshot> | undefined,
  opts: { thesis?: string; unknowns?: FounderUnknown[]; hasEvidence?: boolean } = {},
): FounderSnapshot | undefined {
  if (!s) return undefined;
  const open = (opts.unknowns ?? []).filter((u) => u.status === "open").map((u) => u.question);
  const believe = opts.hasEvidence ? list(s.believe) : [];
  const dontKnow = [...list(s.dontKnow, 6)];
  for (const q of open) if (dontKnow.length < 6 && !dontKnow.some((x) => key(x) === key(q))) dontKnow.push(q);
  const out: FounderSnapshot = {
    building: str(s.building),
    forWhom: str(s.forWhom),
    smallestVersion: str(s.smallestVersion),
    howBuild: str(s.howBuild),
    howOperate: str(s.howOperate),
    companySetup: list(s.companySetup, 5),
    team: str(s.team),
    responsibilities: str(s.responsibilities),
    couldBreak: list(s.couldBreak, 5),
    believe: believe.length ? believe : [NOTHING_BACKED],
    dontKnow,
    changeMind: list(s.changeMind, 4),
    proveNext: list(s.proveNext, 5),
    nextExperiment: str(s.nextExperiment),
    thesis: str(s.thesis) || opts.thesis || "",
  };
  return out.building || out.smallestVersion || out.nextExperiment || out.proveNext.length ? out : undefined;
}
