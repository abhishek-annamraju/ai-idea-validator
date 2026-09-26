/**
 * "Everything in 5 mins": the current model of the idea, not the record of how
 * we got here (that's "Everything Detailed"). Evidence → patterns → synthesis:
 * a few short, labelled statements per part, each traceable to the evidence
 * behind it. Confidence is counted from that evidence, never claimed.
 *
 * It's written by four small agents in parallel (one per part of the page), so
 * no single call is long; offline, it's derived from what's already recorded.
 */
import { z } from "zod/v4";
import { CAST_BY_ID } from "./buddies";
import { docsContext } from "./docs";
import type { EvidenceItem, Idea, Provenance } from "./types";
import type { ProblemBrief, ResearchSession } from "./research/types";

// ——— Vocabulary ————————————————————————————————————————————————————————

export const KINDS = ["fact", "observation", "hypothesis", "assumption", "unknown"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_META: Record<Kind, { icon: string; label: string; hint: string }> = {
  fact: { icon: "✓", label: "Fact", hint: "Directly supported by a source" },
  observation: { icon: "◎", label: "Observation", hint: "A pattern across what people said" },
  hypothesis: { icon: "△", label: "Hypothesis", hint: "A proposed interpretation, not yet tested" },
  assumption: { icon: "◇", label: "Assumption", hint: "Believed, not yet validated" },
  unknown: { icon: "?", label: "Unknown", hint: "No reliable information yet" },
};

export type Confidence = "high" | "medium" | "low";

export const FREQUENCIES = ["rare", "occasional", "frequent", "daily", "unknown"] as const;
export const SEVERITIES = ["low", "medium", "high", "critical", "unknown"] as const;
export const REALITY_KINDS = ["product", "competitor", "manual", "spreadsheet", "outsourcing", "nothing"] as const;
export const COMPETITOR_TYPES = ["direct", "indirect", "substitute"] as const;
export const ASSUMPTION_STATUS = ["validated", "partial", "unvalidated"] as const;
export const ASSUMPTION_AREAS = ["customer", "problem", "solution", "business", "adoption"] as const;
export const GAP_TYPES = ["contradiction", "unknown", "gap", "risk"] as const;
export const IMPACTS = ["high", "medium", "low"] as const;

/** Who can take a question next (routable perspectives). */
export const NEXT_PERSONAS = ["buddies", "mentor", "researcher", "domain_expert", "end_user", "investors", "cofounder"] as const;
export type NextPersona = (typeof NEXT_PERSONAS)[number];
export const NEXT_PERSONA_LABEL: Record<NextPersona, string> = {
  buddies: "Kai & Maya",
  mentor: "Remy",
  researcher: "Research team",
  domain_expert: "Dr Iyer",
  end_user: "Customers",
  investors: "Investor team",
  cofounder: "Cofounders",
};

// ——— Shape ——————————————————————————————————————————————————————————————

export interface Claim {
  text: string;
  kind: Kind;
  refs: string[];
}

export interface IdeaModel {
  // The idea
  idea: { line: string; does: string; forWhom: string };
  customer: { primary: Claim; user: string; buyer: string; bestFit: string; segments: string[] };
  problem: { core: Claim; severity: (typeof SEVERITIES)[number]; frequency: (typeof FREQUENCIES)[number]; who: string[] };
  solution: { hypothesis: Claim; capabilities: { name: string; backed: boolean; refs: string[] }[]; mapping: { problem: string; capability: string }[] };
  value: { primary: Claim; outcomes: string[] };
  // The landscape
  reality: { today: string; patterns: { name: string; kind: (typeof REALITY_KINDS)[number]; note: string; refs: string[] }[] };
  unmet: { main: Claim; supporting: Claim[] };
  competition: { items: { name: string; type: (typeof COMPETITOR_TYPES)[number]; serves: string; solves: string; missing: string; refs: string[] }[]; fit: string };
  market: { context: Claim; signals: Claim[]; segments: string[]; size: string };
  business: { whoPays: Claim; payFor: string; model: string; dynamics: string };
  barriers: (Claim & { tag: string })[];
  // The knowledge state
  learned: (Claim & { detail: string })[];
  assumptions: { text: string; status: (typeof ASSUMPTION_STATUS)[number]; area: (typeof ASSUMPTION_AREAS)[number]; refs: string[] }[];
  gaps: { text: string; type: (typeof GAP_TYPES)[number]; impact: (typeof IMPACTS)[number]; refs: string[] }[];
  next: { question: string; why: string; persona: NextPersona };
}

/** The four agents, and the parts of the page each one writes. */
export const PARTS = {
  core: ["idea", "customer", "problem", "solution", "value"],
  landscape: ["reality", "unmet", "competition"],
  market: ["market", "business", "barriers"],
  knowledge: ["learned", "assumptions", "gaps", "next"],
} as const satisfies Record<string, readonly (keyof IdeaModel)[]>;
export type Part = keyof typeof PARTS;
export const PART_NAMES = Object.keys(PARTS) as Part[];

// ——— Helpers ————————————————————————————————————————————————————————————

/** Plain text: no markdown bold, no leading emoji, one line; cut only at `max` (used to keep the agents' brief small). */
export function cut(s: unknown, max: number): string {
  const t = String(s ?? "")
    .replace(/\*\*/g, "")
    .replace(/^[\s\p{Extended_Pictographic}\uFE0F\u200D❓]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * Plain text for the page. Never truncated here (the page clamps long lines
 * and shows the rest on hover or tap); the cap only guards against runaway text.
 */
export const plain = (s: unknown, _max?: number): string => cut(s, 600);

const known = (t?: string) => Boolean(t && t.trim() && !/^(unknown|not known|n\/a|none yet|insufficient)/i.test(t.trim()));
const uniq = (xs: string[]) => {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = x.toLowerCase().slice(0, 60);
    if (!x || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
const claim = (text: string, kind: Kind, refs: string[] = []): Claim => ({ text: plain(text, 140), kind, refs });
const NONE: Claim = { text: "", kind: "unknown", refs: [] };

/** How we know a piece of evidence, in five words. */
export function kindOf(p: Provenance): Kind {
  if (p === "fact" || p === "source") return "fact";
  if (p === "customer_perspective" || p === "simulated") return "observation";
  if (p === "assumption" || p === "financial_assumption" || p === "user_statement") return "assumption";
  if (p === "unknown" || p === "legal_question") return "unknown";
  return "hypothesis";
}

/** Counted from the evidence a claim cites, never asserted. */
export function confidenceOf(refs: string[], evidence: EvidenceItem[]): { level: Confidence; items: EvidenceItem[] } {
  const items = [...new Set(refs)].map((r) => evidence.find((e) => e.id === r)).filter((e): e is EvidenceItem => Boolean(e));
  const supporting = items.filter((e) => e.polarity !== "contradictory");
  if (items.some((e) => e.polarity === "contradictory") || !supporting.length) return { level: "low", items };
  const sourced = supporting.some((e) => e.provenance === "fact" || e.provenance === "source" || e.source);
  const voices = new Set(supporting.map((e) => e.personaId ?? "you")).size;
  if (supporting.length >= 2 && (sourced || voices >= 2)) return { level: "high", items };
  return { level: "medium", items };
}

/** What the model was built from: when this changes, it's out of date. */
export function modelKey(idea: Idea): string {
  const ended = idea.conversations.filter((c) => c.endedAt || c.result).length;
  const applied = (idea.research ?? []).reduce((n, s) => n + s.appliedFindingIds.length + (s.concluded ? 1 : 0) + (s.problemBrief ? 1 : 0), 0);
  const tested = idea.assumptions.filter((a) => a.tested).length;
  const resolved = idea.unknowns.filter((u) => u.resolved).length;
  const docs = (idea.documents ?? []).filter((d) => d.status === "ready").map((d) => d.id.slice(-4)).join("");
  return ["v2", docs, idea.evidence.length, ended, applied, idea.assumptions.length, tested, idea.unknowns.length, resolved, idea.structure.headline.length, idea.structure.solution.length].join(".");
}

function latestBrief(idea: Idea): { brief?: ProblemBrief; session?: ResearchSession } {
  const sessions = [...(idea.research ?? [])].reverse();
  return { brief: sessions.find((s) => s.problemBrief)?.problemBrief, session: sessions[0] };
}

const latestResult = <K extends "businessCase" | "founderSnapshot">(idea: Idea, key: K) =>
  [...idea.conversations].reverse().map((c) => c.result?.[key]).find(Boolean) as NonNullable<Idea["conversations"][number]["result"]>[K] | undefined;

function frequencyOf(t: string): IdeaModel["problem"]["frequency"] {
  if (/\b(daily|every day|each day|several times a day)\b/i.test(t)) return "daily";
  if (/\b(weekly|every week|often|frequent|regular|recurring)/i.test(t)) return "frequent";
  if (/\b(monthly|sometimes|occasional|now and then|seasonal)/i.test(t)) return "occasional";
  if (/\b(rare|rarely|once|one-off)/i.test(t)) return "rare";
  return "unknown";
}

function severityOf(t: string): IdeaModel["problem"]["severity"] {
  if (/\b(critical|crisis|dangerous|severe)/i.test(t)) return "critical";
  if (/\b(high|major|serious|painful|costly|urgent)/i.test(t)) return "high";
  if (/\b(moderate|medium|annoying|real but)/i.test(t)) return "medium";
  if (/\b(low|minor|mild|nice to have)/i.test(t)) return "low";
  return "unknown";
}

function realityKindOf(t: string): IdeaModel["reality"]["patterns"][number]["kind"] {
  if (/spreadsheet|excel|sheet/i.test(t)) return "spreadsheet";
  if (/nothing|none|put up with|live with|ignore/i.test(t)) return "nothing";
  if (/agency|outsourc|consultant|hire|freelanc/i.test(t)) return "outsourcing";
  if (/manual|paper|whatsapp|phone|email|notebook|by hand|friends|family/i.test(t)) return "manual";
  return "product";
}

/** Which perspective is best placed to take a question. */
export function personaFor(q: string): NextPersona {
  if (/\b(pay|price|pricing|revenue|margin|invest|market size|fund|business model|unit economics|cac|ltv)/i.test(q)) return "investors";
  if (/\b(build|mvp|tech|team|hire|operate|scale|prototype|launch|integrat)/i.test(q)) return "cofounder";
  if (/\b(would (they|people|you)|switch|use it|buy it|try it|customers?|users?)\b/i.test(q)) return "end_user";
  if (/\b(workflow|industry|regulat|clinic|safety|professional|compliance|legal)/i.test(q)) return "domain_expert";
  if (/\b(how many|evidence|data|competitor|research|studies|market|who else|already exist)/i.test(q)) return "researcher";
  return "mentor";
}

/** Where "Investigate →" takes you, with the question ready to send. */
export function investigateHref(ideaId: string, persona: string, question: string): string {
  const q = `?q=${encodeURIComponent(question)}`;
  return persona === "researcher" ? `/idea/${ideaId}/research${q}` : `/idea/${ideaId}/talk/${persona}${q}`;
}

// ——— Offline: derived from what's already recorded ———————————————————————

export function deriveModel(idea: Idea): IdeaModel {
  const s = idea.structure;
  const { brief, session } = latestBrief(idea);
  const bc = latestResult(idea, "businessCase");
  const fs = latestResult(idea, "founderSnapshot");
  const ans = (k: keyof ProblemBrief["answers"]) => (brief && known(brief.answers[k]?.text) ? brief.answers[k].text : "");
  const on = (...dims: string[]) => idea.evidence.filter((e) => e.dimension && dims.includes(e.dimension) && e.polarity !== "contradictory");
  const research = (e: EvidenceItem) => e.provenance === "fact" || e.provenance === "source" || Boolean(e.source);
  const problemEv = on("problem_severity", "user_need");
  const segments = (brief?.segments ?? []).filter((r) => known(r.segment));
  const customers = [...idea.conversations].reverse().find((c) => c.customers)?.customers;
  const forWhom = ans("who") || bc?.targetCustomer || fs?.forWhom || s.users;
  const problemText = ans("what") || s.problem;

  const contradictions = uniq([
    ...(session?.contradictions ?? []).map((c) => plain(c.summary, 140)),
    ...(bc?.contradictions ?? []).map((t) => plain(t, 140)),
  ]);
  const openQs = uniq([...idea.unknowns.filter((u) => !u.resolved).map((u) => plain(u.question, 140)), ...(session?.synthesis?.stillUnknown ?? []).map((t) => plain(t, 140))]);
  const untested = idea.assumptions.filter((a) => !a.tested);
  const tested = idea.assumptions.filter((a) => a.tested);
  const nextQ = openQs[0] || (untested[0] ? `Is it true that ${plain(untested[0].statement).replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}?` : "");

  return {
    idea: { line: plain(s.headline, 120), does: plain(s.solution, 140), forWhom: plain(forWhom, 100) },
    customer: {
      primary: claim(forWhom, ans("who") ? "observation" : "hypothesis"),
      user: plain(s.users, 90),
      buyer: customers?.rohan ? plain(customers.rohan.role, 90) : "",
      bestFit: plain(brief?.leaning?.text || ans("whichSegments"), 100),
      segments: uniq([...segments.map((r) => plain(r.segment, 70)), ...(customers ? Object.values(customers).map((c) => plain(c.role, 70)) : [])]).slice(0, 3),
    },
    problem: {
      core: claim(problemText, problemEv.length ? "observation" : "hypothesis", problemEv.slice(0, 4).map((e) => e.id)),
      severity: severityOf([ans("severity"), ...segments.map((r) => r.severity)].join(" ")),
      frequency: frequencyOf([ans("howOften"), ...segments.map((r) => r.frequency)].join(" ")),
      who: uniq(segments.map((r) => plain(r.segment, 60))).slice(0, 3),
    },
    solution: {
      hypothesis: claim(s.solution, "hypothesis"),
      capabilities: fs?.smallestVersion ? [{ name: plain(fs.smallestVersion, 50), backed: false, refs: [] }] : [],
      mapping: [],
    },
    // Only what the investigation established: never the capture-time guess.
    value: { primary: bc?.valueProposition ? claim(bc.valueProposition, "hypothesis") : NONE, outcomes: [] },
    reality: {
      today: plain(ans("today"), 160),
      patterns: uniq(segments.filter((r) => known(r.workaround)).map((r) => r.workaround))
        .slice(0, 4)
        .map((w) => ({ name: plain(w, 60), kind: realityKindOf(w), note: "", refs: [] })),
    },
    unmet: (() => {
      const needs = on("user_need").sort((a, b) => Number(research(b)) - Number(research(a)));
      return { main: needs[0] ? claim(needs[0].statement, kindOf(needs[0].provenance), [needs[0].id]) : NONE, supporting: needs.slice(1, 4).map((e) => claim(e.statement, kindOf(e.provenance), [e.id])) };
    })(),
    competition: { items: [], fit: plain(bc?.competition, 140) },
    market: (() => {
      const ev = on("market_opportunity").filter(research);
      return { context: ev[0] ? claim(ev[0].statement, kindOf(ev[0].provenance), [ev[0].id]) : NONE, signals: ev.slice(1, 3).map((e) => claim(e.statement, kindOf(e.provenance), [e.id])), segments: [], size: "" };
    })(),
    business: {
      whoPays: bc?.businessModel ? claim(bc.businessModel, "hypothesis") : NONE,
      payFor: "",
      model: "",
      dynamics: customers?.rohan ? plain(customers.rohan.detail, 120) : "",
    },
    barriers: uniq([...segments.filter((r) => known(r.barriers)).map((r) => r.barriers), ...(bc?.legal?.constraints ?? [])])
      .slice(0, 4)
      .map((t) => ({ ...claim(t, "observation"), tag: "" })),
    learned: uniq([...(session?.synthesis?.whatChanged ?? []), ...(bc?.believe ?? []), ...(fs?.believe ?? [])])
      .slice(0, 4)
      .map((t) => ({ ...claim(t, "observation"), detail: "" })),
    assumptions: [...untested, ...tested].slice(0, 5).map((a) => ({
      text: plain(a.statement, 140),
      status: !a.tested ? "unvalidated" : a.verdict === "holds" ? "validated" : "partial",
      area: /pay|price|budget|revenue/i.test(a.statement) ? "business" : /trust|adopt|switch|use/i.test(a.statement) ? "adoption" : "problem",
      refs: [],
    })),
    gaps: [
      ...contradictions.slice(0, 2).map((text) => ({ text, type: "contradiction" as const, impact: "high" as const, refs: [] })),
      ...idea.risks.filter((r) => r.severity === "high").slice(0, 1).map((r) => ({ text: plain(r.statement, 140), type: "risk" as const, impact: "high" as const, refs: [] })),
      ...openQs.slice(1, 3).map((text) => ({ text, type: "unknown" as const, impact: "medium" as const, refs: [] })),
    ].slice(0, 5),
    next: { question: nextQ, why: nextQ ? "The open question that would change the idea most." : "", persona: personaFor(nextQ) },
  };
}

// ——— Live: checking what the agents wrote ———————————————————————————————

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => ((allowed as readonly string[]).includes(String(v)) ? (v as T) : fallback);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * One agent's part, kept honest: only real evidence ids, nothing called a fact
 * or observation without evidence, only perspectives we can route to, text
 * short and plain. Whatever it left empty is filled from what's recorded.
 */
export function normalizePart(part: Part, raw: unknown, idea: Idea, base: IdeaModel = deriveModel(idea)): Partial<IdeaModel> {
  const ids = new Set(idea.evidence.map((e) => e.id));
  const refs = (v: unknown) => [...new Set(arr(v).map(String).filter((r) => ids.has(r)))].slice(0, 8);
  const c = (v: unknown, max = 140): Claim => {
    const o = obj(v);
    const r = refs(o.refs);
    const kind = pick(o.kind, KINDS, "hypothesis");
    return { text: plain(o.text, max), kind: !r.length && (kind === "fact" || kind === "observation") ? "hypothesis" : kind, refs: r };
  };
  const cs = (v: unknown, n: number) => arr(v).map((x) => c(x)).filter((x) => x.text).slice(0, n);
  const strs = (v: unknown, n: number, max = 80) => uniq(arr(v).map((x) => plain(x, max))).slice(0, n);
  const or = <T>(a: T[], b: T[]) => (a.length ? a : b);
  const orC = (a: Claim, b: Claim) => (a.text ? a : b);
  const o = obj(raw);

  if (part === "core") {
    const idea_ = obj(o.idea), cu = obj(o.customer), pr = obj(o.problem), so = obj(o.solution), va = obj(o.value);
    const hyp = c(so.hypothesis);
    return {
      idea: { line: plain(idea_.line, 120) || base.idea.line, does: plain(idea_.does, 140) || base.idea.does, forWhom: plain(idea_.forWhom, 100) || base.idea.forWhom },
      customer: {
        primary: orC(c(cu.primary), base.customer.primary),
        user: plain(cu.user, 90),
        buyer: plain(cu.buyer, 90) || base.customer.buyer,
        bestFit: plain(cu.bestFit, 100) || base.customer.bestFit,
        segments: or(strs(cu.segments, 3, 70), base.customer.segments),
      },
      problem: {
        core: orC(c(pr.core, 160), base.problem.core),
        severity: pick(pr.severity, SEVERITIES, "unknown") === "unknown" ? base.problem.severity : pick(pr.severity, SEVERITIES, "unknown"),
        frequency: pick(pr.frequency, FREQUENCIES, "unknown") === "unknown" ? base.problem.frequency : pick(pr.frequency, FREQUENCIES, "unknown"),
        who: or(strs(pr.who, 3, 60), base.problem.who),
      },
      // A solution is a hypothesis until evidence says otherwise.
      solution: {
        hypothesis: hyp.text ? (hyp.refs.length ? hyp : { ...hyp, kind: "hypothesis" }) : base.solution.hypothesis,
        capabilities: or(
          arr(so.capabilities)
            .map((x) => ({ name: plain(obj(x).name, 50), refs: refs(obj(x).refs) }))
            .filter((x) => x.name)
            .map((x) => ({ ...x, backed: x.refs.length > 0 }))
            .slice(0, 5),
          base.solution.capabilities,
        ),
        mapping: arr(so.mapping)
          .map((x) => ({ problem: plain(obj(x).problem, 80), capability: plain(obj(x).capability, 50) }))
          .filter((x) => x.problem)
          .slice(0, 4),
      },
      value: { primary: orC(c(va.primary), base.value.primary), outcomes: strs(va.outcomes, 4, 40) },
    };
  }
  if (part === "landscape") {
    const re = obj(o.reality), un = obj(o.unmet), co = obj(o.competition);
    return {
      reality: {
        today: plain(re.today, 160) || base.reality.today,
        patterns: or(
          arr(re.patterns)
            .map((x) => ({ name: plain(obj(x).name, 60), kind: pick(obj(x).kind, REALITY_KINDS, "product"), note: plain(obj(x).note, 100), refs: refs(obj(x).refs) }))
            .filter((x) => x.name)
            .slice(0, 5),
          base.reality.patterns,
        ),
      },
      unmet: { main: orC(c(un.main), base.unmet.main), supporting: or(cs(un.supporting, 4), base.unmet.supporting) },
      competition: {
        items: arr(co.items)
          .map((x) => {
            const i = obj(x);
            return { name: plain(i.name, 50), type: pick(i.type, COMPETITOR_TYPES, "direct"), serves: plain(i.serves, 80), solves: plain(i.solves, 80), missing: plain(i.missing, 90), refs: refs(i.refs) };
          })
          .filter((x) => x.name)
          .slice(0, 5),
        fit: plain(co.fit, 140) || base.competition.fit,
      },
    };
  }
  if (part === "market") {
    const ma = obj(o.market), bu = obj(o.business);
    return {
      market: { context: orC(c(ma.context), base.market.context), signals: or(cs(ma.signals, 3), base.market.signals), segments: strs(ma.segments, 3, 70), size: plain(ma.size, 120) },
      business: { whoPays: orC(c(bu.whoPays), base.business.whoPays), payFor: plain(bu.payFor, 100), model: plain(bu.model, 100), dynamics: plain(bu.dynamics, 120) || base.business.dynamics },
      barriers: or(
        arr(o.barriers)
          .map((x) => ({ ...c(x), tag: plain(obj(x).tag, 20) }))
          .filter((x) => x.text)
          .slice(0, 5),
        base.barriers,
      ),
    };
  }
  const nx = obj(o.next);
  const q = plain(nx.question, 140);
  return {
    learned: or(
      arr(o.learned)
        .map((x) => ({ ...c(x), detail: plain(obj(x).detail, 160) }))
        .filter((x) => x.text)
        .slice(0, 5),
      base.learned,
    ),
    assumptions: or(
      arr(o.assumptions)
        .map((x) => {
          const a = obj(x);
          const r = refs(a.refs);
          // "Validated" needs evidence behind it.
          const status = pick(a.status, ASSUMPTION_STATUS, "unvalidated");
          return { text: plain(a.text, 140), status: status === "validated" && !r.length ? "partial" : status, area: pick(a.area, ASSUMPTION_AREAS, "problem"), refs: r };
        })
        .filter((x) => x.text)
        .slice(0, 5),
      base.assumptions,
    ),
    gaps: or(
      arr(o.gaps)
        .map((x) => {
          const g = obj(x);
          return { text: plain(g.text, 140), type: pick(g.type, GAP_TYPES, "unknown"), impact: pick(g.impact, IMPACTS, "medium"), refs: refs(g.refs) };
        })
        .filter((x) => x.text)
        .slice(0, 5),
      base.gaps,
    ),
    next: q ? { question: q, why: plain(nx.why, 120), persona: pick(nx.persona, NEXT_PERSONAS, personaFor(q)) } : base.next,
  };
}

/** Everything the agents wrote, kept honest, over what's recorded. */
export function normalizeModel(parts: Partial<Record<Part, unknown>>, idea: Idea): IdeaModel {
  const base = deriveModel(idea);
  return PART_NAMES.reduce<IdeaModel>((m, p) => (parts[p] ? { ...m, ...normalizePart(p, parts[p], idea, base) } : m), base);
}

/** Is a stored model this version's shape? (Older ones are rebuilt.) */
export function isCurrentModel(m: unknown): m is IdeaModel {
  const o = obj(m);
  return Boolean(o.idea && o.customer && o.learned && o.next && o.reality);
}

// ——— What the agents are given ——————————————————————————————————————————

/** A compact, numbered brief of everything known (evidence as e1…eN, so claims can cite it). */
export function modelInput(idea: Idea) {
  const { brief, session } = latestBrief(idea);
  const bc = latestResult(idea, "businessCase");
  const fs = latestResult(idea, "founderSnapshot");
  const customers = [...idea.conversations].reverse().find((c) => c.customers)?.customers;
  const evidence = idea.evidence.slice(-70);
  return {
    evidenceIds: evidence.map((e) => e.id),
    brief: {
      idea: { headline: cut(idea.structure.headline, 160), problem: cut(idea.structure.problem, 300), solution: cut(idea.structure.solution, 300), users: cut(idea.structure.users, 200) },
      evidence: evidence.map((e, i) => ({
        ref: `e${i + 1}`,
        statement: cut(e.statement, 220),
        how: e.provenance,
        polarity: e.polarity,
        dimension: e.dimension,
        who: e.personaId,
        source: e.source?.title ? cut(e.source.title, 80) : undefined,
      })),
      assumptions: idea.assumptions.map((a) => ({ statement: cut(a.statement, 160), tested: a.tested, verdict: a.verdict })),
      openQuestions: idea.unknowns.filter((u) => !u.resolved).map((u) => cut(u.question, 160)),
      risks: idea.risks.map((r) => cut(r.statement, 160)),
      research: session
        ? { whatChanged: session.synthesis?.whatChanged, contradictsIdea: session.synthesis?.contradictsIdea, stillUnknown: session.synthesis?.stillUnknown, contradictions: session.contradictions.map((c) => cut(c.summary, 200)) }
        : undefined,
      problemBrief: brief
        ? { answers: Object.fromEntries(Object.entries(brief.answers).map(([k, v]) => [k, cut(v.text, 200)])), leaning: brief.leaning?.text, segments: brief.segments.slice(0, 5) }
        : undefined,
      customers: customers
        ? Object.fromEntries(Object.entries(customers).map(([id, c]) => [CAST_BY_ID[id]?.name ?? id, { role: cut(c.role, 160), situation: cut(c.situation, 200), detail: cut(c.detail, 200) }]))
        : undefined,
      businessCase: bc
        ? { targetCustomer: bc.targetCustomer, valueProposition: bc.valueProposition, businessModel: bc.businessModel, gtm: bc.gtm, competition: bc.competition, market: bc.market, keyAssumptions: bc.keyAssumptions, believe: bc.believe, dontKnow: bc.dontKnow, biggestRisks: bc.biggestRisks }
        : undefined,
      founder: fs ? { building: fs.building, forWhom: fs.forWhom, smallestVersion: fs.smallestVersion, believe: fs.believe, dontKnow: fs.dontKnow, couldBreak: fs.couldBreak } : undefined,
      perspectivesHeard: idea.personasVisited,
      documents: docsContext(idea.documents) || undefined,
    },
  };
}
export type ModelInput = ReturnType<typeof modelInput>;

/** Map the agents' e1…eN citations back to evidence ids. */
export function mapRefs(raw: unknown, evidenceIds: string[]): unknown {
  const walk = (v: unknown, key?: string): unknown => {
    if (Array.isArray(v))
      return key === "refs" ? v.map((r) => (typeof r === "string" && /^e\d+$/.test(r) ? evidenceIds[Number(r.slice(1)) - 1] : undefined)).filter(Boolean) : v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(raw);
}

// ——— What each agent writes (plain JSON schemas: small, no defaults) ————————

const P = z.string();
const R = z.array(P);
const C = z.object({ text: P, kind: z.enum(KINDS), refs: R });

export const PART_SCHEMAS = {
  core: z.object({
    idea: z.object({ line: P, does: P, forWhom: P }),
    customer: z.object({ primary: C, user: P, buyer: P, bestFit: P, segments: z.array(P) }),
    problem: z.object({ core: C, severity: z.enum(SEVERITIES), frequency: z.enum(FREQUENCIES), who: z.array(P) }),
    solution: z.object({ hypothesis: C, capabilities: z.array(z.object({ name: P, refs: R })), mapping: z.array(z.object({ problem: P, capability: P })) }),
    value: z.object({ primary: C, outcomes: z.array(P) }),
  }),
  landscape: z.object({
    reality: z.object({ today: P, patterns: z.array(z.object({ name: P, kind: z.enum(REALITY_KINDS), note: P, refs: R })) }),
    unmet: z.object({ main: C, supporting: z.array(C) }),
    competition: z.object({ items: z.array(z.object({ name: P, type: z.enum(COMPETITOR_TYPES), serves: P, solves: P, missing: P, refs: R })), fit: P }),
  }),
  market: z.object({
    market: z.object({ context: C, signals: z.array(C), segments: z.array(P), size: P }),
    business: z.object({ whoPays: C, payFor: P, model: P, dynamics: P }),
    barriers: z.array(z.object({ text: P, kind: z.enum(KINDS), refs: R, tag: P })),
  }),
  knowledge: z.object({
    learned: z.array(z.object({ text: P, detail: P, kind: z.enum(KINDS), refs: R })),
    assumptions: z.array(z.object({ text: P, status: z.enum(ASSUMPTION_STATUS), area: z.enum(ASSUMPTION_AREAS), refs: R })),
    gaps: z.array(z.object({ text: P, type: z.enum(GAP_TYPES), impact: z.enum(IMPACTS), refs: R })),
    next: z.object({ question: P, why: P, persona: z.enum(NEXT_PERSONAS) }),
  }),
} satisfies Record<Part, z.ZodType>;
