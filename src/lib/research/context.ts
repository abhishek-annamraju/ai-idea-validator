import { docsContext } from "../docs";
import { getPersona, callName } from "../personas";
import { DIMENSIONS, type Idea } from "../types";
import type { ResearchContext } from "./types";

/**
 * No researcher starts from a blank page. Before the meeting (and before every
 * mission) the team gets the idea's whole story: what you said, what the
 * Observatory shows, earlier conversations and research, evidence,
 * assumptions, hypotheses, contradictions, unknowns and what changed lately.
 */
export function buildResearchContext(idea: Idea, userPriorities: string[] = []): ResearchContext {
  const s = idea.structure;
  const ended = idea.conversations.filter((c) => c.endedAt && c.result);
  const previous = (idea.research ?? []).flatMap((r) =>
    r.findings.map((f) => ({ statement: f.statement, researcher: f.researcherId, provenance: f.provenance })),
  );
  const contradictions = [
    ...idea.evidence.filter((e) => e.polarity === "contradictory").map((e) => e.statement),
    ...DIMENSIONS.filter((d) => idea.dimensions[d.key].state === "contradictory").map(
      (d) => `${d.label}: the evidence points both ways${idea.dimensions[d.key].note ? ` (${idea.dimensions[d.key].note})` : ""}`,
    ),
    ...(idea.research ?? []).flatMap((r) => r.contradictions.map((c) => c.summary)),
  ];
  return {
    idea: {
      mode: idea.mode,
      headline: s.headline,
      pitch: idea.rawInput,
      understanding: s.understanding,
      problem: s.problem,
      solution: s.solution,
      users: s.users,
      domain: s.domain,
    },
    whatIKnow: DIMENSIONS.map((d) => ({
      dimension: d.key,
      label: d.label,
      state: idea.dimensions[d.key].state,
      note: idea.dimensions[d.key].note,
    })),
    conversations: ended.map((c) => {
      const p = getPersona(c.personaId);
      return { with: p ? callName(p) : (c.personaName ?? c.personaId), after: c.result!.after, changes: c.result!.changes.slice(0, 4) };
    }),
    previousResearch: previous.slice(-24),
    evidence: idea.evidence.slice(-24).map((e) => ({
      statement: e.statement,
      provenance: e.provenance,
      polarity: e.polarity,
      dimension: e.dimension,
    })),
    assumptions: idea.assumptions.filter((a) => !a.tested).map((a) => a.statement),
    hypotheses: idea.experiments.map((e) => e.hypothesis),
    contradictions: [...new Set(contradictions)].slice(0, 12),
    unknowns: idea.unknowns.filter((u) => !u.resolved).map((u) => u.question),
    recentChanges: idea.journey
      .slice(-6)
      .map((j) => (j.detail ? `${j.title}: ${j.detail}` : j.title)),
    history: (idea.research ?? []).map(
      (r) => `Research on ${new Date(r.createdAt).toDateString()}: ${r.findings.length} findings, ${r.missions.filter((m) => m.status === "done").length} missions`,
    ),
    userPriorities,
    documents: docsContext(idea.documents) || undefined,
  };
}

/** The context as plain text, for prompts (user text is scrubbed server-side before this). */
export function contextText(c: ResearchContext): string {
  const list = (xs: string[], empty = "(none yet)") => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : `- ${empty}`);
  return [
    `THE IDEA (${c.idea.mode}): ${c.idea.headline}`,
    `In the user's own words: "${c.idea.pitch}"`,
    c.idea.understanding && `Current understanding: ${c.idea.understanding}`,
    c.idea.problem && `Problem (as framed): ${c.idea.problem}`,
    c.idea.solution && `Solution in mind: ${c.idea.solution}`,
    c.idea.users && `Who it might help: ${c.idea.users}`,
    c.idea.domain && `Domain: ${c.idea.domain}`,
    c.documents && `DOCUMENTS THE FOUNDER SHARED (digests; each read in full). Use them, name them when they matter, and treat their claims as the founder's material to check, not as evidence:\n${c.documents}`,
    `WHAT WE KNOW SO FAR (Observatory):\n${c.whatIKnow.map((w) => `- ${w.label}: ${w.state}${w.note ? ` (${w.note})` : ""}`).join("\n")}`,
    `EARLIER CONVERSATIONS:\n${list(c.conversations.map((x) => `with ${x.with}: ${x.after}${x.changes.length ? ` [${x.changes.join("; ")}]` : ""}`))}`,
    `EARLIER RESEARCH (don't repeat it):\n${list(c.previousResearch.map((x) => `[${x.researcher}, ${x.provenance}] ${x.statement}`))}`,
    `EVIDENCE:\n${list(c.evidence.map((e) => `[${e.provenance}, ${e.polarity}] ${e.statement}`))}`,
    `UNTESTED ASSUMPTIONS:\n${list(c.assumptions)}`,
    `HYPOTHESES UNDER TEST:\n${list(c.hypotheses)}`,
    `CONTRADICTIONS:\n${list(c.contradictions)}`,
    `OPEN UNKNOWNS:\n${list(c.unknowns)}`,
    `RECENT CHANGES:\n${list(c.recentChanges)}`,
    `WHAT THE USER ASKED US TO LOOK AT:\n${list(c.userPriorities, "(nothing specific)")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
