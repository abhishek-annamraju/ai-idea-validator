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

/** A concise headline drawn from the user's own words. */
function deriveHeadline(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "Untitled idea";
  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0];
  const candidate = firstSentence.length <= 90 ? firstSentence : cleaned.slice(0, 88);
  return candidate.replace(/[.!?]+$/, "").trim();
}

/**
 * Produce a structured interpretation. Every field is either drawn verbatim
 * from the user's words or clearly framed as a tentative reading.
 */
export function structureIdea(raw: string): IdeaStructure {
  const text = raw.trim();
  const domain = detectDomain(text);

  const problem =
    extractClause(text, [
      "problem is",
      "problem with",
      "struggle with",
      "struggling with",
      "pain point",
      "frustrated by",
      "hard to",
      "difficult to",
      "nobody",
      "can't",
      "cannot",
      "waste",
    ]) || "";

  const solution =
    extractClause(text, [
      "solution",
      "i want to build",
      "i'm building",
      "im building",
      "app that",
      "tool that",
      "platform that",
      "system that",
      "service that",
      "helps",
      "lets you",
      "so that",
      "which would",
    ]) || firstSentences(text, 1);

  const users =
    extractClause(text, [
      "for people",
      "for small",
      "for teams",
      "for companies",
      "for businesses",
      "used by",
      "aimed at",
      "target",
      "customers are",
      "users are",
    ]) || "";

  const motivation =
    extractClause(text, [
      "because",
      "i noticed",
      "i realised",
      "i realized",
      "i saw",
      "reason",
      "frustrated",
      "matters",
    ]) || "";

  const understanding =
    firstSentences(text, 2) ||
    "Still listening — tell me a little more and I'll sketch what I'm hearing.";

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
  if (structure.problem)
    out.push(`The people you have in mind actually experience this problem.`);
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
