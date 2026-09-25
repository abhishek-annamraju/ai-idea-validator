/**
 * The research web-search playbook: how every investigator searches.
 *
 * The full, canonical version lives in docs/research-playbook.md. This file
 * holds the working parts: the rules every search call is given, and the
 * "layers" a mission is split into. Layers run side by side (each its own
 * request, so each finishes inside the server's time limit) and together make
 * one complete search: the open web AND the places people talk, never one as
 * a backup for the other.
 *
 * Pure data, safe to import in the browser.
 */
import type { Mode } from "../types";
import type { ResearcherId, SignalKey } from "./team";
import type { ResearchMission } from "./types";

/** Where people talk about a problem in their own words: forums, social, practitioner blogs. */
export const PEOPLE_DOMAINS = [
  "reddit.com",
  "linkedin.com",
  "quora.com",
  "news.ycombinator.com",
  "x.com",
  "twitter.com",
  "medium.com",
  "substack.com",
  "stackexchange.com",
  "indiehackers.com",
] as const;

/** Reviews, Q&A and support communities: how people describe a problem and today's tools, and how they work around them. */
export const REVIEW_DOMAINS = [
  "g2.com",
  "capterra.com",
  "trustradius.com",
  "getapp.com",
  "producthunt.com",
  "spiceworks.com",
  "github.com",
  "stackexchange.com",
  "reddit.com",
] as const;

/** The rules every search call works by (condensed from docs/research-playbook.md). */
export const SEARCH_PLAYBOOK = `RESEARCH WEB SEARCH PLAYBOOK — how the Research Triplets search. The goal is not to collect links; it is to find information that could CHANGE the user's understanding of the idea. Research answers "What's actually happening out there?", never "Is this a good startup?" (that judgment stays with the user). Never run one generic search (like "AI procurement startup") and call it done.

1. Start from what is already known (the idea, what the team has found, the searches already run) and never research blindly or repeat a search.
2. Turn the mission into a precise research question before searching: QUESTION (what are we establishing?), WHY (why it matters to the idea), CURRENT BELIEF, UNKNOWN, WHAT WOULD CHANGE (what evidence would materially change our understanding).
3. Expand the terminology first. The user's wording is rarely the market's: consider the customer's words, industry terms, technical terms, competitor terms, older terms, abbreviations, synonyms and problem language ("frustrating", "manual", "takes too long").
4. Search in layers: DISCOVERY (broad: "[problem]", "[problem] complaints", "[problem] alternatives", "[problem] forum") → DIRECT EVIDENCE (specific entities, surveys, reports, reviews) → PRIMARY SOURCES (official sites, pricing pages, government, filings, papers, original surveys, documentation) → REAL USER SIGNALS (forums, reviews, communities, GitHub issues, Q&A) → CONTRADICTION (try to disprove the current belief).
5. Vary queries by INTENT, not just keywords: entity, problem, behaviour (how people solve it today), commercial, competitive, failure, contradiction, trend, primary-source. Use exact phrases in quotes and OR for variants; add a year for anything that changes over time.
6. Geography and segments matter: don't use global evidence as local evidence, and don't average everyone together. Note the role, industry, company size, country and date behind each signal, and look for where it concentrates.
7. Source quality: TIER 1 primary/authoritative (government, regulators, filings, official docs and pricing, original research, customer case studies); TIER 2 strong secondary (respected industry publications, research organisations, credible financial press); TIER 3 community/user signal (Reddit, forums, reviews: excellent for pain, behaviour and language, not proof of scale); TIER 4 low confidence (SEO content farms, unsourced listicles, anonymous or AI-written pages: leads only, never the basis of a claim).
8. Source diversity: ten articles repeating one press release are ONE signal. Look for independent kinds of evidence (a user discussion, an independent review, official documentation, public data, research).
9. Follow the source chain: when a secondary source makes an important claim, look for the original and cite that.
10. Quotes: short, verbatim, never manufactured. One anonymous comment is not "users believe"; say "one buyer on r/procurement says…" or "several threads describe…" only when the sources show several.
11. Contradictions: for every important belief ask "what would make this wrong?" and search for it. Mixed evidence stays mixed; don't turn it into yes or no.
12. Information gain: spend searches where they could change the target customer, invalidate the problem, reveal a major competitor or a failed attempt, change pricing assumptions, or reveal a technical or regulatory barrier. Skip generic industry descriptions, minor company details and statistics that are already established.
13. Stop when searches stop producing new information, not when a budget runs out; if something surprising appears, follow it (it may become a rabbit hole for the team).`;

/** How many searches one layer may run, by how deep the idea deserves (a hobby gets a quick look). */
export function searchBudget(mode: Mode | undefined): number {
  return mode === "hobby" ? 2 : 3;
}

export interface SearchLayer {
  id: string;
  label: string;
  /** Scan layers: the signal questions this layer mainly feeds. */
  covers?: SignalKey[];
  /** Only these sites (subdomains included); otherwise the open web. */
  domains?: readonly string[];
  /** What this layer searches for, and how. */
  strategy: string;
}

/** The signal scan: five layers, side by side — the open web and the places people talk. */
export const SCAN_LAYERS: SearchLayer[] = [
  {
    id: "discovery",
    label: "Open web: discovery",
    covers: ["conversation", "tribe", "signal"],
    strategy:
      "OPEN WEB, DISCOVERY AND DIRECT EVIDENCE. First expand the terminology (how the people with this problem, the industry and the market actually name it). Then search broadly for the problem itself (\"[problem]\", \"[problem] challenges\", \"[problem] survey\", \"[problem] report\", \"[problem] statistics\") and follow what you discover to surveys, industry publications and primary sources. Establish who has this problem, in which roles, industries, company sizes and countries, and how widely it is documented.",
  },
  {
    id: "people",
    label: "Where people talk",
    covers: ["conversation", "tribe", "words"],
    domains: PEOPLE_DOMAINS,
    strategy:
      "REAL USER SIGNALS: this search only reaches Reddit, LinkedIn, Quora, Hacker News, X and practitioner blogs, so everything here is people talking. Search the problem the way people who live it would type it, broad first (\"issues in [field]\", \"[task] is so painful\", \"[role] frustrations\", \"how do you deal with [task]\", \"anyone else [problem]\"), then narrower with the words you see them use. Collect specific posts: who is posting (role, company size, industry, country), where (which subreddit, group or forum), when, and what they say in their own words.",
  },
  {
    id: "reviews",
    label: "Reviews and workarounds",
    covers: ["words", "outside"],
    domains: REVIEW_DOMAINS,
    strategy:
      "BEHAVIOUR AND WORKAROUNDS: this search only reaches review sites, Q&A and support communities (G2, Capterra, TrustRadius, Product Hunt, Spiceworks, GitHub, Stack Exchange, Reddit). Find how people solve the problem today and what they complain about: \"best tool for [task]\", \"alternative to [tool]\", \"[task] spreadsheet\", \"[task] manual process\", \"[tool] reviews\", \"[tool] complaints\", \"wish there was\", \"takes too long\", \"too expensive\".",
  },
  {
    id: "trend",
    label: "Open web: how widespread, and changing",
    covers: ["signal", "outside"],
    strategy:
      "OPEN WEB, TREND AND ADJACENT SEGMENTS. How widespread, recurring or emerging is this? Search for what is changing (technology, regulation, economics, behaviour, competition) with the current year, for job posts that describe the work, and for neighbouring roles, industries and countries with the same problem. Compare global with local evidence where the idea is local.",
  },
  {
    id: "contradiction",
    label: "Trying to prove it wrong",
    covers: ["clue", "conversation"],
    strategy:
      "CONTRADICTION SEARCH on the open web: try to DISPROVE the idea's core belief that this problem is real and worth solving. Search \"[problem] not a problem\", \"why companies don't [solve it this way]\", \"[approach] failed\", \"problems with [approach]\", \"[approach] adoption barriers\", \"[category] startup failures\", \"[current workaround] works fine\". Report what you find honestly, including evidence that the belief survives.",
  },
];

/** A mission after the scan: its researcher's own source ecosystem, plus a challenge layer. */
const EVIDENCE_STRATEGY: Record<ResearcherId, string> = {
  problem:
    "PROBLEM, PEOPLE AND NEED (Naya). Discover the people from the evidence; never invent a target persona and never infer age, income, gender or any demographic without a source that shows it. Cover what this mission asks, drawing on: THE TRIBE (who experiences it; the segments the evidence actually shows: demographic where meaningful, behavioural, and for B2B role, seniority, industry, company size, geography and team structure; who feels it most; who's overlooked; whether it differs between segments); THE PAIN (real? how often, how severe or costly, who's hit directly and indirectly, what happens when it isn't solved); THE BEHAVIOUR (what they do today: tools, products, services, manual workarounds; the time, money and effort spent; the compromises; say vs do); THE LANGUAGE (their own words and phrases, how segments describe it differently, repeated frustrations and desired outcomes); THE TRIGGER (when it becomes urgent, what causes it, who notices first, what makes someone look for a solution); THE BARRIER (why it isn't solved: awareness, trust, cost, effort, complexity, availability, habit, regulation, switching cost; by segment); STAYING POWER (recurring? repeat behaviour, retention, ongoing demand). Prioritise Reddit, forums and communities, user reviews, support discussions, Q&A, surveys, published interviews, research papers and official statistics (for demographics). Search in the domain's own words: complaints, \"how do I…\", \"best tool for…\", \"alternative to…\", \"frustrated with…\", \"manual process…\", \"takes too long…\", \"wish there was…\", \"switched from…\". Keep the role, country, size and date behind every signal.",
  business:
    "BUSINESS, MARKET AND COMPETITORS. Establish who already solves this (direct and indirect competitors, substitutes, and the workarounds where money or time is already spent), who pays today, pricing and business models, how customers discover and buy, distribution patterns, what earlier companies and products attempted, market gaps and evidence of real commercial demand. Not just a list of competitors. Prioritise company websites, official pricing pages, customer case studies, annual reports, investor material, government statistics, credible industry reports and trade press. Map competitors in five passes: the exact solution, the underlying problem, the desired outcome, the current workaround (consultants, services, spreadsheets) and adjacent categories, then look at discovered companies individually (pricing, customers, funding, reviews, complaints). Search for failures (\"[company] shut down\", \"pivoted\", \"discontinued\") and distinguish confirmed reasons from speculation. Willingness to pay needs evidence of real spending, not complaints.",
  technology:
    "TECHNOLOGY, DATA, REGULATION AND OPERATIONS. Establish the technology and data required, APIs, integrations and infrastructure, technical dependencies and feasibility, reliability requirements and where the system could break, how the workflow operates today and the human involvement it needs, operational bottlenecks, hidden implementation costs, security, compliance and regulatory constraints where relevant, and what makes deployment or scaling difficult. Prioritise official technical documentation, academic papers, GitHub, engineering blogs, standards bodies, benchmarks, APIs and licensing terms, regulators and official guidance, implementation case studies and job descriptions. Search \"[technology] limitations\", \"accuracy\", \"in production\", \"cost\", \"[data] API\", \"[data] licensing\", \"[industry] regulation [country]\", \"[industry] integration\", \"[industry] implementation failure\". Establish what actually works, not what marketing claims; for regulation, only official sources settle it.",
};

/** Naya's challenge search: go looking for the segment, behaviour or spending that would prove the belief wrong. */
const NAYA_CHALLENGE =
  "CHALLENGE SEARCH for Naya: for every important belief here, actively search for the evidence that could prove it wrong. If we believe one group has the problem (say, young users), look for evidence that another (older users) has it more. If we believe SMEs are the target, look at large enterprises and other segments. If people say the problem is severe, look for their actual behaviour and spending. If people say they want a solution, check whether they actually adopt or pay for the ones that already exist. Search forums, reviews and community discussions as well as the open web, and report honestly, including evidence that the belief survives.";

export function missionLayers(m: ResearchMission): SearchLayer[] {
  if (m.task) return [];
  if (m.step === 0) return SCAN_LAYERS;
  const owner = m.researcherIds[0] ?? "problem";
  if (owner === "problem")
    return [
      { id: "evidence", label: "Evidence", strategy: EVIDENCE_STRATEGY.problem },
      { id: "challenge", label: "Trying to prove it wrong", strategy: NAYA_CHALLENGE },
    ];
  return [
    { id: "evidence", label: "Evidence", strategy: EVIDENCE_STRATEGY[owner] },
    {
      id: "challenge",
      label: "Challenge and real users",
      strategy:
        "CONTRADICTION AND REAL USER SIGNALS for this mission. What would make the team's current belief here wrong? Search for it on the open web (failures, complaints, \"why people don't…\", \"problems with…\", adoption barriers, alternatives that already work), and for what people who live this say about it in forums and reviews. Report what you find honestly, including evidence that the belief survives.",
    },
  ];
}

/** The layer ids a mission runs (what the browser asks the server for). */
export function missionLayerIds(m: ResearchMission): string[] {
  return missionLayers(m).map((l) => l.id);
}

export function layerFor(m: ResearchMission, id: string | undefined): SearchLayer | undefined {
  return id ? missionLayers(m).find((l) => l.id === id) : undefined;
}
