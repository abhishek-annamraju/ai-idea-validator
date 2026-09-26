/**
 * The Structured tab: the current model of the idea (not the record of how we
 * got here). Short statements, labelled by how we know them, each traceable to
 * the evidence behind it. Confidence is counted from that evidence, never
 * claimed by the model.
 */
import { z } from "zod/v4";
import { CAST_BY_ID } from "./buddies";
import { DIMENSIONS, type EvidenceItem, type Idea, type Provenance } from "./types";
import type { ProblemBrief, ResearchSession } from "./research/types";

// ——— Shape ——————————————————————————————————————————————————————————————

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

const str = (max: number) => z.string().catch("").transform((s) => clip(s, max));
const list = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .catch([])
    .transform((a) => a.slice(0, max));

const ClaimSchema = z.object({
  text: str(160),
  kind: z.enum(KINDS).catch("hypothesis"),
  refs: list(z.string(), 8),
});
export type Claim = z.infer<typeof ClaimSchema>;

export const FREQUENCIES = ["rare", "occasional", "frequent", "daily", "unknown"] as const;
export const SEVERITIES = ["low", "medium", "high", "critical", "unknown"] as const;
export const ALT_KINDS = ["competitor", "software", "manual", "spreadsheet", "outsourcing", "nothing"] as const;

const PersonSchema = z.object({
  name: str(40),
  role: str(60),
  context: str(120),
  need: str(120),
  pain: str(120),
  behavior: str(120),
  jtbd: str(160),
  more: z
    .object({
      goals: list(str(100), 4),
      emotional: list(str(100), 4),
      social: list(str(100), 4),
      alternatives: list(str(100), 4),
      buying: str(140),
      barriers: list(str(100), 4),
      quotes: list(str(160), 3),
    })
    .prefault({} as never),
  refs: list(z.string(), 8),
});
export type Person = z.infer<typeof PersonSchema>;

const AlternativeSchema = z.object({
  name: str(60),
  kind: z.enum(ALT_KINDS).catch("software"),
  who: str(80),
  why: str(120),
  missing: str(120),
  refs: list(z.string(), 6),
});
export type Alternative = z.infer<typeof AlternativeSchema>;

export const IdeaModelSchema = z.object({
  glance: z.object({ idea: str(160), forWhom: str(120), problem: str(160), solution: str(160) }).prefault({} as never),
  problem: z
    .object({
      core: ClaimSchema.prefault({} as never),
      who: list(str(60), 5),
      pains: list(ClaimSchema, 5),
      frequency: z.enum(FREQUENCIES).catch("unknown"),
      severity: z.enum(SEVERITIES).catch("unknown"),
      consequences: list(ClaimSchema, 4),
      rootCauses: list(ClaimSchema, 4),
    })
    .prefault({} as never),
  people: list(PersonSchema, 4),
  needs: z
    .object({
      top: list(z.object({ need: str(100), strength: z.enum(["strong", "moderate", "weak"]).catch("weak") }), 5),
      jobs: z.object({ functional: list(str(100), 3), emotional: list(str(100), 3), social: list(str(100), 3) }).prefault({} as never),
      unmet: list(str(120), 4),
    })
    .prefault({} as never),
  alternatives: list(AlternativeSchema, 6),
  solution: z
    .object({
      proposed: ClaimSchema.prefault({} as never),
      capabilities: list(str(60), 6),
      mapping: list(z.object({ problem: str(100), capability: str(80) }), 6),
      value: list(ClaimSchema, 2),
    })
    .prefault({} as never),
  gaps: z
    .object({
      contradictions: list(z.object({ text: str(160), sides: list(str(120), 2) }), 4),
      assumptions: list(ClaimSchema, 5),
      unknowns: list(str(140), 5),
      questions: list(str(140), 5),
    })
    .prefault({} as never),
  next: list(z.object({ question: str(140), why: str(120), persona: z.string().catch("researcher") }), 5),
});
export type IdeaModel = z.infer<typeof IdeaModelSchema>;
export type NextItem = IdeaModel["next"][number] & { persona: NextPersona };

// ——— Helpers ————————————————————————————————————————————————————————————

export function clip(s: string, max: number): string {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

const known = (t?: string) => Boolean(t && t.trim() && !/^(unknown|not known|n\/a|none yet)\b/i.test(t.trim()));

/** How we know a piece of evidence, in the tab's five words. */
export function kindOf(p: Provenance): Kind {
  if (p === "fact" || p === "source") return "fact";
  if (p === "customer_perspective" || p === "simulated") return "observation";
  if (p === "assumption" || p === "financial_assumption" || p === "user_statement") return "assumption";
  if (p === "unknown" || p === "legal_question") return "unknown";
  return "hypothesis";
}

/** Counted from the evidence a claim cites, never asserted. */
export function confidenceOf(refs: string[], evidence: EvidenceItem[]): { level: Confidence; items: EvidenceItem[] } {
  const items = refs.map((r) => evidence.find((e) => e.id === r)).filter((e): e is EvidenceItem => Boolean(e));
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
  return [idea.evidence.length, ended, applied, idea.assumptions.length, tested, idea.unknowns.length, resolved, idea.structure.headline.length, idea.structure.solution.length].join(".");
}

function latestBrief(idea: Idea): { brief?: ProblemBrief; session?: ResearchSession } {
  const sessions = [...(idea.research ?? [])].reverse();
  const session = sessions.find((s) => s.problemBrief);
  return { brief: session?.problemBrief, session: sessions[0] };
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
  if (/\b(critical|crisis|dangerous|life|severe)/i.test(t)) return "critical";
  if (/\b(high|major|serious|painful|costly|urgent)/i.test(t)) return "high";
  if (/\b(moderate|medium|annoying|real but)/i.test(t)) return "medium";
  if (/\b(low|minor|mild|nice to have)/i.test(t)) return "low";
  return "unknown";
}

function altKindOf(t: string): Alternative["kind"] {
  if (/spreadsheet|excel|sheet/i.test(t)) return "spreadsheet";
  if (/nothing|none|put up with|live with|ignore/i.test(t)) return "nothing";
  if (/agency|outsourc|consultant|hire|freelanc/i.test(t)) return "outsourcing";
  if (/manual|paper|whatsapp|phone|email|notebook|by hand|google|friends|family/i.test(t)) return "manual";
  return "software";
}

/** Which perspective is best placed to take a question. */
export function personaFor(q: string): NextPersona {
  if (/\b(pay|price|pricing|revenue|margin|invest|market size|fund|business model|unit economics|cac|ltv)/i.test(q)) return "investors";
  if (/\b(build|mvp|tech|team|hire|operate|scale|prototype|launch)/i.test(q)) return "cofounder";
  if (/\b(would (they|people|you)|switch|use it|buy it|try it|customers?|users?)\b/i.test(q)) return "end_user";
  if (/\b(workflow|industry|regulat|clinic|safety|professional|compliance|legal)/i.test(q)) return "domain_expert";
  if (/\b(how many|evidence|data|competitor|research|studies|market|who else|already exist)/i.test(q)) return "researcher";
  return "mentor";
}

const claim = (text: string, kind: Kind, refs: string[] = []): Claim => ({ text: clip(text, 160), kind, refs });
const evClaim = (e: EvidenceItem): Claim => claim(e.statement, kindOf(e.provenance), [e.id]);
const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

// ——— Offline: derived from what's already there —————————————————————————

export function deriveModel(idea: Idea): IdeaModel {
  const s = idea.structure;
  const { brief, session } = latestBrief(idea);
  const bc = latestResult(idea, "businessCase");
  const fs = latestResult(idea, "founderSnapshot");
  const ans = (k: keyof ProblemBrief["answers"]) => (brief && known(brief.answers[k]?.text) ? brief.answers[k].text : "");
  const on = (...dims: string[]) => idea.evidence.filter((e) => e.dimension && dims.includes(e.dimension));
  const problemEv = on("problem_severity", "user_need").filter((e) => e.polarity !== "contradictory");
  const segments = (brief?.segments ?? []).filter((r) => known(r.segment));

  const forWhom = ans("who") || bc?.targetCustomer || fs?.forWhom || s.users;
  const problemText = ans("what") || s.problem;
  const customers = [...idea.conversations].reverse().find((c) => c.customers)?.customers;

  const people: Person[] = customers
    ? (Object.entries(customers) as [string, { role: string; situation: string; detail: string }][]).map(([id, c]) =>
        PersonSchema.parse({
          name: CAST_BY_ID[id]?.name ?? id,
          role: c.role,
          context: c.situation,
          behavior: c.detail,
          refs: idea.evidence.filter((e) => e.provenance === "customer_perspective").map((e) => e.id),
        }),
      )
    : segments.slice(0, 4).map((r) =>
        PersonSchema.parse({
          name: r.segment,
          role: "Segment",
          context: known(r.trigger) ? r.trigger : "",
          pain: known(r.severity) ? r.severity : "",
          behavior: known(r.workaround) ? r.workaround : "",
          more: { barriers: known(r.barriers) ? [r.barriers] : [] },
        }),
      );

  const alternatives: Alternative[] = [
    ...segments
      .filter((r) => known(r.workaround))
      .map((r) => AlternativeSchema.parse({ name: r.workaround, kind: altKindOf(r.workaround), who: r.segment, missing: known(r.barriers) ? r.barriers : "" })),
    ...on("competition")
      .slice(0, 3)
      .map((e) => AlternativeSchema.parse({ name: e.source?.title ?? e.statement, kind: "competitor", why: e.source ? e.statement : "", refs: [e.id] })),
    ...(bc?.competition ? [AlternativeSchema.parse({ name: "Existing competitors", kind: "competitor", why: bc.competition })] : []),
  ].slice(0, 6);

  const contradictions = [
    ...(session?.contradictions ?? []).map((c) => ({ text: clip(c.summary, 160), sides: [] as string[] })),
    ...(bc?.contradictions ?? []).map((t) => ({ text: clip(t, 160), sides: [] as string[] })),
    ...idea.evidence.filter((e) => e.polarity === "contradictory").map((e) => ({ text: clip(e.statement, 160), sides: [] as string[] })),
  ].slice(0, 4);

  const openQs = uniq([
    ...idea.unknowns.filter((u) => !u.resolved).map((u) => u.question),
    ...(session?.synthesis?.stillUnknown ?? []),
    ...(fs?.dontKnow ?? []),
    ...(bc?.dontKnow ?? []),
  ]);
  const untested = idea.assumptions.filter((a) => !a.tested);
  const blind = DIMENSIONS.filter((d) => idea.dimensions[d.key]?.state === "unknown").map((d) => `${d.label}: no evidence yet`);

  const nextQs = [...openQs, ...untested.map((a) => `Is it true that ${a.statement.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}?`)];
  const next = nextQs.slice(0, 5).map((q, i) => ({
    question: clip(q, 140),
    why: i < openQs.length ? "Still open: answering it changes the idea most." : "An assumption the idea rests on, not tested yet.",
    persona: personaFor(q),
  }));

  return IdeaModelSchema.parse({
    glance: { idea: s.headline, forWhom, problem: problemText, solution: s.solution },
    problem: {
      core: claim(problemText, problemEv.length ? "observation" : "hypothesis", problemEv.slice(0, 4).map((e) => e.id)),
      who: uniq([...segments.map((r) => r.segment), ...(people.length && customers ? people.map((p) => p.role) : []), ...(segments.length || customers ? [] : [s.users])]).slice(0, 5),
      pains: problemEv.slice(0, 4).map(evClaim),
      frequency: frequencyOf([ans("howOften"), ...segments.map((r) => r.frequency)].join(" ")),
      severity: severityOf([ans("severity"), ...segments.map((r) => r.severity)].join(" ")),
      consequences: ans("whenUrgent") ? [claim(ans("whenUrgent"), "observation", brief?.answers.whenUrgent.findingIds ?? [])] : [],
      rootCauses: ans("whyNot") ? [claim(ans("whyNot"), "observation", brief?.answers.whyNot.findingIds ?? [])] : [],
    },
    people,
    needs: {
      top: on("user_need")
        .filter((e) => e.polarity === "supporting")
        .slice(0, 4)
        .map((e) => ({ need: e.statement, strength: kindOf(e.provenance) === "fact" ? "strong" : "moderate" })),
      unmet: [],
    },
    alternatives,
    solution: {
      proposed: claim(s.solution, "hypothesis"),
      capabilities: fs?.smallestVersion ? [fs.smallestVersion] : [],
      value: [bc?.valueProposition || s.potentialValue].filter(Boolean).map((t) => claim(t!, "hypothesis")),
    },
    gaps: {
      contradictions,
      assumptions: untested.slice(0, 5).map((a) => claim(a.statement, "assumption")),
      unknowns: blind.slice(0, 5),
      questions: openQs.slice(0, 5),
    },
    next,
  });
}

// ——— Live: checking what the model wrote ————————————————————————————————

/**
 * Keep the model honest: only real evidence ids, nothing called a fact or an
 * observation without evidence, only perspectives we can route to, and
 * anything it left empty filled from what we already know.
 */
export function normalizeModel(raw: unknown, idea: Idea): IdeaModel {
  const m = IdeaModelSchema.parse(raw ?? {});
  const base = deriveModel(idea);
  const ids = new Set(idea.evidence.map((e) => e.id));
  const fix = (c: Claim): Claim => {
    const refs = c.refs.filter((r) => ids.has(r));
    const kind = !refs.length && (c.kind === "fact" || c.kind === "observation") ? "hypothesis" : c.kind;
    return { ...c, refs, kind };
  };
  const fixAll = (cs: Claim[]) => cs.filter((c) => c.text).map(fix);
  const or = <T>(a: T[], b: T[]) => (a.length ? a : b);
  const orText = (a: string, b: string) => a || b;
  const solution = fix(m.solution.proposed.text ? m.solution.proposed : base.solution.proposed);
  return {
    glance: {
      idea: orText(m.glance.idea, base.glance.idea),
      forWhom: orText(m.glance.forWhom, base.glance.forWhom),
      problem: orText(m.glance.problem, base.glance.problem),
      solution: orText(m.glance.solution, base.glance.solution),
    },
    problem: {
      core: fix(m.problem.core.text ? m.problem.core : base.problem.core),
      who: or(m.problem.who.filter(Boolean), base.problem.who),
      pains: or(fixAll(m.problem.pains), base.problem.pains),
      frequency: m.problem.frequency !== "unknown" ? m.problem.frequency : base.problem.frequency,
      severity: m.problem.severity !== "unknown" ? m.problem.severity : base.problem.severity,
      consequences: or(fixAll(m.problem.consequences), base.problem.consequences),
      rootCauses: or(fixAll(m.problem.rootCauses), base.problem.rootCauses),
    },
    people: or(
      m.people.filter((p) => p.name).map((p) => ({ ...p, refs: p.refs.filter((r) => ids.has(r)) })),
      base.people,
    ),
    needs: {
      top: or(m.needs.top.filter((n) => n.need), base.needs.top),
      jobs: m.needs.jobs,
      unmet: m.needs.unmet.filter(Boolean),
    },
    alternatives: or(
      m.alternatives.filter((a) => a.name).map((a) => ({ ...a, refs: a.refs.filter((r) => ids.has(r)) })),
      base.alternatives,
    ),
    // A solution is a hypothesis until evidence says otherwise.
    solution: {
      proposed: solution.refs.length ? solution : { ...solution, kind: "hypothesis" },
      capabilities: or(m.solution.capabilities.filter(Boolean), base.solution.capabilities),
      mapping: m.solution.mapping.filter((x) => x.problem),
      value: or(fixAll(m.solution.value), base.solution.value),
    },
    gaps: {
      contradictions: or(m.gaps.contradictions.filter((c) => c.text), base.gaps.contradictions),
      assumptions: or(fixAll(m.gaps.assumptions).map((c) => ({ ...c, kind: c.refs.length ? c.kind : ("assumption" as Kind) })), base.gaps.assumptions),
      unknowns: or(m.gaps.unknowns.filter(Boolean), base.gaps.unknowns),
      questions: or(m.gaps.questions.filter(Boolean), base.gaps.questions),
    },
    next: or(
      m.next
        .filter((n) => n.question)
        .map((n) => ({ ...n, persona: (NEXT_PERSONAS as readonly string[]).includes(n.persona) ? n.persona : personaFor(n.question) })),
      base.next,
    ),
  };
}

/** Where "Investigate →" takes you, with the question ready to send. */
export function investigateHref(ideaId: string, persona: string, question: string): string {
  const q = `?q=${encodeURIComponent(question)}`;
  return persona === "researcher" ? `/idea/${ideaId}/research${q}` : `/idea/${ideaId}/talk/${persona}${q}`;
}

// ——— What the model is given ————————————————————————————————————————————

/** A compact, numbered brief of everything known (evidence as e1…eN, so claims can cite it). */
export function modelInput(idea: Idea) {
  const { brief, session } = latestBrief(idea);
  const bc = latestResult(idea, "businessCase");
  const fs = latestResult(idea, "founderSnapshot");
  const customers = [...idea.conversations].reverse().find((c) => c.customers)?.customers;
  const evidence = idea.evidence.slice(-60);
  return {
    evidenceIds: evidence.map((e) => e.id),
    brief: {
      structure: {
        headline: idea.structure.headline,
        problem: idea.structure.problem,
        solution: idea.structure.solution,
        users: idea.structure.users,
        context: idea.structure.context,
        value: idea.structure.potentialValue,
      },
      evidence: evidence.map((e, i) => ({
        ref: `e${i + 1}`,
        statement: clip(e.statement, 220),
        how: e.provenance,
        polarity: e.polarity,
        dimension: e.dimension,
        who: e.personaId,
        source: e.source?.title,
      })),
      assumptions: idea.assumptions.map((a) => ({ statement: clip(a.statement, 160), tested: a.tested, verdict: a.verdict })),
      openQuestions: idea.unknowns.filter((u) => !u.resolved).map((u) => clip(u.question, 160)),
      risks: idea.risks.map((r) => clip(r.statement, 160)),
      contradictions: (session?.contradictions ?? []).map((c) => clip(c.summary, 200)),
      problemBrief: brief
        ? { answers: Object.fromEntries(Object.entries(brief.answers).map(([k, v]) => [k, clip(v.text, 200)])), segments: brief.segments.slice(0, 5) }
        : undefined,
      customers,
      businessCase: bc
        ? { targetCustomer: bc.targetCustomer, valueProposition: bc.valueProposition, competition: bc.competition, keyAssumptions: bc.keyAssumptions, dontKnow: bc.dontKnow }
        : undefined,
      founder: fs ? { building: fs.building, forWhom: fs.forWhom, smallestVersion: fs.smallestVersion, dontKnow: fs.dontKnow } : undefined,
      perspectivesHeard: idea.personasVisited,
    },
  };
}
export type ModelInput = ReturnType<typeof modelInput>;

/** Map the model's e1…eN citations back to evidence ids. */
export function mapRefs(raw: unknown, evidenceIds: string[]): unknown {
  const walk = (v: unknown, key?: string): unknown => {
    if (Array.isArray(v))
      return key === "refs" ? v.map((r) => (typeof r === "string" && /^e\d+$/.test(r) ? evidenceIds[Number(r.slice(1)) - 1] : undefined)).filter(Boolean) : v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(raw);
}

// ——— What the model writes (plain JSON schema: no defaults or transforms) ———

const P = z.string();
const PClaim = z.object({ text: P, kind: z.enum(KINDS), refs: z.array(P) });
/** The structured output the model returns; checked by `normalizeModel` afterwards. */
export const ModelOutputSchema = z.object({
  glance: z.object({ idea: P, forWhom: P, problem: P, solution: P }),
  problem: z.object({
    core: PClaim,
    who: z.array(P),
    pains: z.array(PClaim),
    frequency: z.enum(FREQUENCIES),
    severity: z.enum(SEVERITIES),
    consequences: z.array(PClaim),
    rootCauses: z.array(PClaim),
  }),
  people: z.array(
    z.object({
      name: P,
      role: P,
      context: P,
      need: P,
      pain: P,
      behavior: P,
      jtbd: P,
      more: z.object({ goals: z.array(P), emotional: z.array(P), social: z.array(P), alternatives: z.array(P), buying: P, barriers: z.array(P), quotes: z.array(P) }),
      refs: z.array(P),
    }),
  ),
  needs: z.object({
    top: z.array(z.object({ need: P, strength: z.enum(["strong", "moderate", "weak"]) })),
    jobs: z.object({ functional: z.array(P), emotional: z.array(P), social: z.array(P) }),
    unmet: z.array(P),
  }),
  alternatives: z.array(z.object({ name: P, kind: z.enum(ALT_KINDS), who: P, why: P, missing: P, refs: z.array(P) })),
  solution: z.object({ proposed: PClaim, capabilities: z.array(P), mapping: z.array(z.object({ problem: P, capability: P })), value: z.array(PClaim) }),
  gaps: z.object({
    contradictions: z.array(z.object({ text: P, sides: z.array(P) })),
    assumptions: z.array(PClaim),
    unknowns: z.array(P),
    questions: z.array(P),
  }),
  next: z.array(z.object({ question: P, why: P, persona: z.enum(NEXT_PERSONAS) })),
});
