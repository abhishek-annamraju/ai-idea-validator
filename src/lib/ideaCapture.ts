import type { IdeaStructure } from "./types";

/**
 * Idea capture: turn natural spoken/typed input into an evolving structured
 * interpretation, live and client-side. This is deliberately transparent — it
 * reasons only about what the user actually said and marks everything it is not
 * sure about, so an inference is never dressed up as a fact.
 */

const DOMAIN_KEYWORDS: { domain: string; words: string[] }[] = [
  { domain: "healthcare", words: ["health", "patient", "clinic", "hospital", "doctor", "nurse", "medical", "care", "therapy", "diagnos"] },
  { domain: "pharma", words: ["pharma", "drug", "molecule", "clinical trial", "biotech", "compound"] },
  { domain: "energy", words: ["energy", "grid", "solar", "battery", "renewable", "power", "carbon", "emission"] },
  { domain: "procurement", words: ["procure", "supplier", "sourcing", "purchasing", "vendor", "rfp", "supply chain"] },
  { domain: "manufacturing", words: ["manufactur", "factory", "production", "assembly", "plant", "machin", "inventory"] },
  { domain: "education", words: ["student", "teacher", "learn", "course", "classroom", "school", "tutor", "curriculum"] },
  { domain: "finance", words: ["finance", "bank", "invest", "loan", "payment", "accounting", "trading", "fintech"] },
  { domain: "retail / commerce", words: ["shop", "store", "retail", "ecommerce", "customer", "product catalog", "checkout"] },
  { domain: "food & hospitality", words: ["restaurant", "kitchen", "menu", "chef", "cafe", "food", "hospitality", "booking"] },
  { domain: "logistics", words: ["logistic", "delivery", "shipping", "fleet", "route", "warehouse", "freight"] },
  { domain: "real estate", words: ["property", "real estate", "tenant", "landlord", "lease", "housing"] },
  { domain: "developer tools", words: ["developer", "api", "sdk", "code", "engineer", "devops", "ci/cd", "framework"] },
  { domain: "creative / media", words: ["music", "art", "video", "podcast", "creator", "design", "writing", "game"] },
];

function detectDomain(text: string): string {
  const lower = text.toLowerCase();
  let best = { domain: "general", score: 0 };
  for (const { domain, words } of DOMAIN_KEYWORDS) {
    const score = words.reduce(
      (n, w) => n + (lower.includes(w) ? 1 : 0),
      0,
    );
    if (score > best.score) best = { domain, score };
  }
  return best.domain;
}

function firstSentences(text: string, n: number): string {
  const parts = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  return parts.slice(0, n).join(" ").trim();
}

function extractClause(text: string, cues: string[]): string | null {
  const lower = text.toLowerCase();
  for (const cue of cues) {
    const idx = lower.indexOf(cue);
    if (idx === -1) continue;
    const after = text.slice(idx + cue.length);
    const clause = after.split(/(?<=[.!?])\s+/)[0];
    if (clause && clause.trim().length > 3) {
      return clause.trim().replace(/^[,:;\s]+/, "");
    }
  }
  return null;
}

// Audience nouns, longest first so "small manufacturers" wins over "manufacturers".
const AUDIENCES = [
  "small manufacturers",
  "procurement teams",
  "indie hackers",
  "small businesses",
  "content creators",
  "manufacturers",
  "entrepreneurs",
  "professionals",
  "freelancers",
  "clinicians",
  "developers",
  "caregivers",
  "recruiters",
  "restaurants",
  "commuters",
  "retailers",
  "musicians",
  "engineers",
  "designers",
  "marketers",
  "customers",
  "companies",
  "students",
  "teachers",
  "patients",
  "founders",
  "startups",
  "suppliers",
  "landlords",
  "tenants",
  "investors",
  "creators",
  "shoppers",
  "gamers",
  "writers",
  "farmers",
  "drivers",
  "doctors",
  "nurses",
  "buyers",
  "makers",
  "parents",
  "schools",
  "clinics",
  "teams",
  "people",
  "users",
];

const INTENT_RE =
  /^\s*(?:i(?:'m| am)?\s+)?(?:really\s+|just\s+)?(?:want(?:ing)?\s+to|would\s+like\s+to|hope\s+to|hoping\s+to|trying\s+to|plan(?:ning)?\s+to|thinking\s+(?:about|of)|exploring|building|creating|create|build|make|making|develop(?:ing)?|launch(?:ing)?|design(?:ing)?|working\s+on|look(?:ing)?\s+to|start(?:ing)?)\s+/i;

/**
 * Strip "I want to build a…" style intent framing down to the idea's core noun
 * phrase, and report whether such framing was actually present.
 */
function parseCore(text: string): { core: string; hadIntent: boolean } {
  let t = text.replace(/\s+/g, " ").trim();
  t = t.split(/(?<=[.!?])\s+/)[0] || t;
  let hadIntent = false;
  let prev = "";
  do {
    prev = t;
    const next = t.replace(INTENT_RE, "");
    if (next !== t) hadIntent = true;
    t = next;
  } while (t !== prev);
  t = t.replace(/^(?:a|an|the)\s+/i, "");
  return { core: t.trim(), hadIntent };
}

function lowerFirst(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

function withArticle(phrase: string): string {
  if (!phrase) return phrase;
  if (/^(?:a|an|the|some|my|our|your|this)\b/i.test(phrase)) return phrase;
  return (/^[aeiou]/i.test(phrase) ? "an " : "a ") + phrase;
}

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Pull the audience noun the idea is aimed at, if one is named. */
function extractAudience(text: string): string {
  const lower = text.toLowerCase();
  for (const a of AUDIENCES) {
    if (new RegExp(`\\b${a}\\b`).test(lower)) return cap(a);
  }
  return "";
}

/** Pull the goal — what the idea is trying to let people do. */
function extractGoal(core: string): string {
  const m = core.match(
    /\b(?:where|that|which|to|so\s+that|so\s+they\s+can|helps?|lets?|allow(?:s|ing)?|enabl(?:e|es|ing))\b\s+(.+)$/i,
  );
  let g = m ? m[1] : "";
  // Drop a leading helper verb + its object, e.g. "helps entrepreneurs …" → "…".
  g = g.replace(/^(?:helps?|lets?|allows?|enables?|assists?|gives?|makes?)\s+[\w'-]+\s+/i, "");
  // Drop a leading subject like "entrepreneurs can" / "they could".
  g = g.replace(
    /^(?:the\s+|a\s+|an\s+)?[a-z][\w'-]*\s+(?:can|could|will|would|should|may|might|are\s+able\s+to|to)\s+/i,
    "",
  );
  g = g.replace(/^(?:can|could|will|would|should|to)\s+/i, "");
  return g.replace(/[.!?]+$/, "").trim();
}

const PAIN_CUES = [
  "problem is",
  "problem with",
  "struggle with",
  "struggling with",
  "pain point",
  "frustrated by",
  "hard to",
  "difficult to",
  "waste",
  "wastes",
  "wasting",
  "too slow",
  "too expensive",
  "no easy way",
  "no good way",
  "spend hours",
  "spend days",
];

const BAD_GOAL_START = /^(?:is|are|was|were|be|does|do|did|has|have|had|being)\b/i;

/** A concise headline drawn from the user's own words, minus the framing. */
function deriveHeadline(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "Untitled idea";
  const { core, hadIntent } = parseCore(cleaned);
  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
  // For prose, a headline shouldn't swallow the whole problem+solution run-on.
  const base = hadIntent && core ? core : firstSentence.split(/[,;—]|\s-\s/)[0].trim();
  const title = cap(base || firstSentence).replace(/[.!?]+$/, "").trim();
  return title.length <= 90 ? title : title.slice(0, 88).trim() + "…";
}

/**
 * Produce a structured interpretation. This is the honest, no-API fallback: it
 * reasons only about the user's own words. Inferences are paraphrases (never
 * verbatim echoes) and are clearly labelled as inferences by the panel;
 * genuinely unclear fields are left empty and shown as Unknown.
 */
export function structureIdea(raw: string): IdeaStructure {
  const text = raw.trim();
  const domain = detectDomain(text);
  const { core, hadIntent } = parseCore(text);
  const audience = extractAudience(text);
  const firstSentence = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/)[0] || text;

  let understanding = "";
  let problem = "";
  let solution = "";

  // A noun-phrase idea ("A marketplace that…") reads like a solution, even
  // without "I want to build" framing — as long as it isn't a problem statement.
  const startsNounPhrase = /^(?:a|an|the)\s+\w+/i.test(firstSentence);
  const looksLikeProblem =
    /[,;—]| so that | so |\bwaste|\bwastes|\bstruggl|\bproblem|\bhard to\b|\bspend (?:hours|days)|\bno (?:easy|good) way/i.test(
      firstSentence,
    );
  const nounCore = hadIntent
    ? core
    : startsNounPhrase && !looksLikeProblem
      ? firstSentence.replace(/^(?:a|an|the)\s+/i, "").trim()
      : "";

  if (!text) {
    understanding = "";
  } else if (nounCore) {
    // Treat the core as a solution noun phrase and paraphrase it.
    understanding = `You're exploring ${withArticle(nounCore)}.`;
    solution = cap(withArticle(nounCore));
    const goal = extractGoal(nounCore) || extractGoal(text);
    const statedProblem = extractClause(text, PAIN_CUES);
    const inferred =
      goal && goal.split(/\s+/).length >= 2 && !BAD_GOAL_START.test(goal)
        ? `${audience || "The people you have in mind"} may not have a reliable, low-effort way to ${goal} today.`
        : "";
    problem = statedProblem || inferred;
  } else {
    // Prose: often "<problem>, <solution>". Split on the first connector.
    const split = firstSentence.match(/^(.*?)(?:,| so that | so |;| — |\s-\s|\.\s)\s*(.+)$/i);
    const stripLead = (s: string) =>
      s.replace(/^(?:so\s+that|so|and|then|which|that|but|where|while)\s+/i, "").trim();
    if (split && split[1].trim().length > 6 && split[2].trim().length > 6) {
      const p = split[1].trim();
      const s = stripLead(split[2].trim());
      problem = cap(p).replace(/[.!?]+$/, "") + ".";
      solution = cap(s).replace(/[.!?]+$/, "") + ".";
      understanding = `You're describing ${lowerFirst(p)} — and a fix where ${lowerFirst(s)}.`;
    } else {
      understanding = cap(firstSentence).replace(/[.!?]+$/, "") + ".";
      problem = extractClause(text, PAIN_CUES) || "";
      solution =
        extractClause(text, ["assistant could", "app could", "tool could", "system could", "could ", "would ", "by "]) ||
        "";
    }
  }

  // Users: the named audience, or a "for X" clause if present.
  const users =
    audience ||
    extractClause(text, ["for people", "for small", "for teams", "for companies", "used by", "aimed at"]) ||
    "";

  const motivation =
    extractClause(text, [
      "because",
      "i noticed",
      "i realised",
      "i realized",
      "i saw",
      "i keep",
      "annoys me",
      "frustrates me",
      "matters to me",
    ]) || "";

  return {
    headline: deriveHeadline(text),
    understanding,
    problem,
    solution,
    users,
    context: domain === "general" ? "" : `This appears to sit in the ${domain} space.`,
    motivation,
    potentialValue: "",
    potentialMetrics: suggestMetrics(text, domain),
    domain,
  };
}

function suggestMetrics(text: string, domain: string): string[] {
  const lower = text.toLowerCase();
  const metrics = new Set<string>();
  if (/time|hours|faster|slow|manual/.test(lower)) metrics.add("Time saved");
  if (/cost|money|save|cheap|expensive|budget/.test(lower)) metrics.add("Cost reduction");
  if (/use|adopt|user|customer/.test(lower)) metrics.add("Adoption");
  if (/keep|retain|return|repeat/.test(lower)) metrics.add("Retention");
  if (/error|mistake|quality|accura/.test(lower)) metrics.add("Error / quality rate");
  if (domain === "finance" || /revenue|sales|pay/.test(lower)) metrics.add("Revenue / willingness to pay");
  if (metrics.size === 0) {
    metrics.add("Time saved");
    metrics.add("Adoption");
  }
  return [...metrics].slice(0, 5);
}

/** Initial assumptions the system detects (clearly labelled as assumptions). */
export function detectInitialAssumptions(structure: IdeaStructure): string[] {
  const out: string[] = [];
  const who = structure.users || "The people you have in mind";
  if (structure.problem)
    out.push(`${who} actually experience this problem the way you imagine.`);
  else out.push(`There is a real, felt problem here (we haven't pinned it down yet).`);
  out.push(`Current alternatives are insufficient for them.`);
  if (structure.solution)
    out.push(`Your approach meaningfully improves on what they do today.`);
  if (structure.domain !== "general")
    out.push(`The realities of the ${structure.domain} space allow this to work.`);
  return out.slice(0, 4);
}

/** Initial unknowns worth investigating. */
export function detectInitialUnknowns(structure: IdeaStructure): string[] {
  const out = [
    "How severe is the problem, really?",
    "Would the people you imagine actually pay for this?",
    "What already solves this today?",
  ];
  if (structure.domain !== "general")
    out.push(`What constraints does the ${structure.domain} domain impose?`);
  return out;
}
