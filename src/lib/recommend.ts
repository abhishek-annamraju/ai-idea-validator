import { biggestUncertainty } from "./evidenceEngine";
import { PERSONAS, canonicalPersonaId, personasForMode, type PersonaDefinition } from "./personas";
import type { DimensionKey, Idea } from "./types";

/**
 * Recommend who to talk to next. The system *suggests* based on the biggest
 * current uncertainty but never forces a path — it always returns alternates,
 * and the UI lets the user choose anyone.
 */

const DIMENSION_TO_PERSONA: Record<DimensionKey, string> = {
  problem_severity: "end_user",
  user_need: "end_user",
  willingness_to_pay: "end_user",
  competition: "investors",
  differentiation: "investors",
  technical_feasibility: "cofounder",
  economics: "investors",
  market_opportunity: "researcher",
  regulatory_risk: "investors",
  evidence_quality: "researcher",
};

export interface Recommendation {
  primary: PersonaDefinition;
  reason: string;
  alternates: PersonaDefinition[];
  uncertaintyLabel: string;
}

/** Where the idea is on the journey: friends → Remy → the research team → the SME. */
export type ResearchState = "none" | "active" | "done";

export function researchState(idea: Idea): ResearchState {
  const latest = idea.research?.[idea.research.length - 1];
  if (!latest) return "none";
  return latest.status === "complete" || latest.concluded ? "done" : "active";
}

/**
 * Who you've already seen: anyone whose "what changed" you took, anyone you
 * actually talked to (even if you left without saving), and the research team
 * once they've started.
 */
export function visitedPersonaIds(idea: Idea): Set<string> {
  const v = new Set(idea.personasVisited.map(canonicalPersonaId));
  for (const c of idea.conversations) if (c.messages.some((m) => m.role === "user")) v.add(canonicalPersonaId(c.personaId));
  if (idea.research?.length) v.add("researcher");
  return v;
}

export function recommendNext(idea: Idea): Recommendation {
  const available = personasForMode(idea.mode);
  const { dimension, label } = biggestUncertainty(idea);

  const visited = visitedPersonaIds(idea);
  const wantedId = DIMENSION_TO_PERSONA[dimension];

  const pool = available.length ? available : PERSONAS.filter((p) => !p.hidden);
  const byId = (id: string) => pool.find((p) => p.id === id);

  // The journey first: your close buddies, then Remy, then the research team, then the SME, then the customers, then the Investor Team.
  const ended = idea.conversations.filter((c) => c.endedAt).length;
  const research = researchState(idea);
  // (Research already under way or done takes you straight back to it / on to the SME.)
  const journey: { persona?: PersonaDefinition; when: boolean; reason: () => string }[] = [
    { persona: byId("buddies"), when: ended === 0 && !visited.has("buddies") && research === "none", reason: () => reasonFor(idea, dimension, label) },
    {
      persona: byId("researcher"),
      when: research === "active",
      reason: () => "The triplets are at work on this. Step back into their room: see what they've found and ask them anything. 🔬",
    },
    {
      persona: byId("domain_expert"),
      when: research === "done" && !visited.has("domain_expert"),
      reason: () => "The research team has reported. Dr Iyer has lived this problem: she'll tell you what the research can't see from outside. 🧭",
    },
    {
      persona: byId("end_user"),
      when: research === "done" && visited.has("domain_expert") && !visited.has("end_user"),
      reason: () => "You know what the research says and how it really works. Now hear how people who might use or buy it react: three private calls with Mira, Asha and Rohan. 📞",
    },
    {
      persona: byId("investors"),
      when: research === "done" && visited.has("end_user") && !visited.has("investors"),
      reason: () => "You've heard from people who might use or buy it. Now build the business case: Arjun, Leela, Daniel and Clara are at the Beach House, and there's a seat for you. 🌅",
    },
    {
      persona: byId("cofounder"),
      when: research === "done" && visited.has("investors") && !visited.has("cofounder"),
      reason: () => "The business case is taking shape. Arin and Nia are on the terrace, wondering whether to build this with you: what would it actually take? 🌃",
    },
    { persona: byId("mentor"), when: !visited.has("mentor"), reason: () => mentorReason(idea, dimension, label) },
    {
      persona: byId("researcher"),
      when: research === "none",
      reason: () => "Time for evidence. Naya, Aarini and Vera will go and find out what the world actually says about this. 🔬",
    },
  ];
  const step = journey.find((j) => j.persona && j.when);

  let primary: PersonaDefinition =
    step?.persona ?? byId(wantedId) ?? pool.find((p) => p.focusDimensions.includes(dimension)) ?? pool[0];

  // Past the journey: if the pick was already visited, nudge on to someone new on the same question.
  if (!step && visited.has(primary.id)) {
    const fresh = pool.find((p) => !visited.has(p.id) && p.focusDimensions.includes(dimension));
    if (fresh) primary = fresh;
  }

  const reason = step ? step.reason() : reasonFor(idea, dimension, label);

  const alternates = pool
    .filter((p) => p.id !== primary.id)
    .sort((a, b) => {
      // Unvisited first, then those touching the uncertainty.
      const av = visited.has(a.id) ? 1 : 0;
      const bv = visited.has(b.id) ? 1 : 0;
      if (av !== bv) return av - bv;
      const ad = a.focusDimensions.includes(dimension) ? 0 : 1;
      const bd = b.focusDimensions.includes(dimension) ? 0 : 1;
      return ad - bd;
    })
    .slice(0, 3);

  return { primary, reason, alternates, uncertaintyLabel: label };
}

function reasonFor(idea: Idea, dimension: DimensionKey, label: string): string {
  const d = idea.dimensions[dimension];
  const conversations = idea.conversations.filter((c) => c.endedAt).length;
  if (conversations === 0) {
    return `Fresh idea, no baggage yet. Kai and Maya are coming over — Kai will poke holes in it, Maya will ask what it's based on. Best way to start. 🙂`;
  }
  switch (d.state) {
    case "contradictory":
      return `The evidence on ${label.toLowerCase()} is pulling in two directions. 😬 Worth untangling before you build anything on top of it.`;
    case "unknown":
      return `We know basically nothing about ${label.toLowerCase()} yet — it's the biggest hole in the picture right now.`;
    case "weak":
      return `${label} is running on vibes so far. 🤏 One focused chat could firm it up… or cheerfully break it.`;
    default:
      return `${label} is the wobbliest part of the picture at the moment.`;
  }
}

function mentorReason(idea: Idea, dimension: DimensionKey, label: string): string {
  if (idea.dimensions[dimension].state === "contradictory") {
    return `The evidence on ${label.toLowerCase()} is pulling both ways. Remy's good at that: often it's the question that's off, not the answer. ☕`;
  }
  if (idea.conversations.filter((c) => c.endedAt).length === 1) {
    return `You've had the gut check from Kai and Maya. Before the specialists, Remy's good at the question underneath: what has to be true about the people involved. ☕`;
  }
  return `There are a lot of untested assumptions stacked up. Remy's good at finding the one hiding underneath the others. ☕`;
}

/** How far you've got with someone: never met, talked (or research under way), or talked it through to "what changed". */
export type Exploration = "new" | "visited" | "discussed";

export function explorationOf(idea: Idea, personaId: string): Exploration {
  const id = canonicalPersonaId(personaId);
  if (id === "researcher") {
    const r = researchState(idea);
    if (r === "done") return "discussed";
    return r === "active" ? "visited" : "new";
  }
  if (idea.conversations.some((c) => canonicalPersonaId(c.personaId) === id && c.endedAt && c.result)) return "discussed";
  return visitedPersonaIds(idea).has(id) ? "visited" : "new";
}

/**
 * Everyone you could talk to next, for the "someone else" picker: those you
 * haven't explored first (Nex's suggestion at the top), then those you've
 * visited, then those you've already talked it through with.
 */
export function pickerOrder(idea: Idea, personas: PersonaDefinition[], exclude?: string): { persona: PersonaDefinition; status: Exploration; suggested: boolean }[] {
  const rank: Record<Exploration, number> = { new: 0, visited: 1, discussed: 2 };
  const suggested = recommendNext(idea).primary.id;
  return personas
    .filter((p) => p.id !== exclude)
    .map((persona, i) => ({ persona, status: explorationOf(idea, persona.id), suggested: persona.id === suggested, i }))
    .sort((a, b) => rank[a.status] - rank[b.status] || Number(b.suggested) - Number(a.suggested) || a.i - b.i)
    .map(({ persona, status, suggested: s }) => ({ persona, status, suggested: s && status !== "discussed" }));
}
