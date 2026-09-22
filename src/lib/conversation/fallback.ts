import { getPersona, type PersonaDefinition } from "../personas";
import { uid, now } from "../id";
import type {
  ChatMessage,
  EvidenceItem,
  InvestigationResult,
  Provenance,
} from "../types";
import type { ConverseRequest, ConverseResponse, IdeaSnapshot } from "./contract";

/**
 * Deterministic, honest conversation engine used when no model API is
 * configured. It reasons only about what the user actually said and about the
 * idea's own structure. Crucially it NEVER fabricates external sources,
 * statistics or competitors: research-flavoured personas here explicitly mark
 * external claims as UNKNOWN and note that live research was unavailable.
 */

function msg(role: ChatMessage["role"], content: string, extra?: Partial<ChatMessage>): ChatMessage {
  return { id: uid("m"), role, content, createdAt: now(), ...extra };
}

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

/** Grab a short, meaningful phrase from the user's last message to echo back. */
function echo(messages: ChatMessage[]): string {
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser) return "";
  const cleaned = lastUser.content.replace(/\s+/g, " ").trim();
  const clause = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
  return clause.length > 120 ? clause.slice(0, 117) + "…" : clause;
}

function subject(idea: IdeaSnapshot): string {
  return idea.headline || idea.solution || "your idea";
}

// Persona-specific organic probes. Deterministic order, but varied by turn.
const PROBES: Record<string, string[]> = {
  best_friend: [
    "Who's the very first person you'd want to try this — someone real, with a name?",
    "What made you think of this in the first place? There's usually a moment.",
    "If they said no, what would their reason be? I think that reason is the whole game.",
    "Be honest — is this a problem people complain about, or one you've noticed for them?",
  ],
  mentor: [
    "What's the single wedge — the one thing you'd do first and better than anyone?",
    "Most ideas like this die on distribution, not on product. How would the first ten people even find it?",
    "What has to be true in the first month for you to keep going?",
    "Where does this get harder as it gets bigger? That's usually where the real work is.",
  ],
  end_user: [
    "Walk me through the exact moment in my day this would show up. What am I doing right before?",
    "What am I using right now instead — even if it's just a notebook and stubbornness?",
    "How often does this actually happen to me? Daily pain and monthly pain are very different.",
    "What would make me quit using it in week two?",
  ],
  economic_buyer: [
    "What's the number? Per seat, per month, per outcome — give me something to react to.",
    "Whose budget does this come out of, and what do they stop funding to fund this?",
    "What's my measurable return, and how long until I see it?",
    "What's my cheapest alternative that's 'good enough'? I'll be tempted by it.",
  ],
  researcher: [
    "What's the single claim you'd most want checked against the real world first?",
    "Is the trend here real and growing, or are we assuming it? We should separate those.",
    "Has someone tried a version of this before? What happened to them is evidence.",
    "What would count as strong evidence here, versus just a hopeful anecdote?",
  ],
  tech_expert: [
    "What's the hardest technical part — the bit that stops this being a weekend hack?",
    "Where does the data come from, and what breaks when it's wrong or missing?",
    "Build, buy, or wire together existing pieces — which is this, honestly?",
    "What has to run reliably every single day for people to trust it?",
  ],
  business_expert: [
    "Give me the three numbers this lives or dies on. Just three.",
    "What does it cost you to deliver this once, after you've built it?",
    "At what price does a customer feel it's a bargain, and at what price does your math work?",
    "How do you get a customer, and roughly what does getting one cost?",
  ],
  competitor: [
    "What are people using instead today — including 'nothing' and 'a spreadsheet'?",
    "Why is switching to you worth the hassle? Switching is expensive for people.",
    "If an incumbent copied your best feature next quarter, what's left that's yours?",
    "Who already owns the attention of the customer you want?",
  ],
  skeptic: [
    "Name the one belief this whole thing rests on. I want to try to break it.",
    "Who would never buy this — and why is that group bigger than you're assuming?",
    "What's the boring existing thing that already solves 80% of this for free?",
    "What piece of evidence, if you found it, would make you walk away? Let's go find it.",
  ],
  experiment_designer: [
    "What's the one thing we most need to learn next? Everything follows from that.",
    "What could you put in front of a real person in the next few days — not the finished thing, just a signal?",
    "What result would actually change your mind, in either direction?",
    "Could we fake the hardest part and see if anyone bites before we build it?",
  ],
  domain_expert: [
    "Which part of this touches the messy realities of how the work actually gets done?",
    "There are rules and habits here outsiders miss. Which one are you least sure about?",
    "Who in this field has to say yes for this to reach the people who'd use it?",
    "What's 'obvious' to insiders here that would surprise you?",
  ],
};

function openerLines(persona: PersonaDefinition, idea: IdeaSnapshot): ChatMessage[] {
  const seed = subject(idea).length;
  const opener = pick(persona.openers, seed);
  const tailored = tailoredOpen(persona, idea);
  const notes: ChatMessage[] = [msg("persona", opener)];
  if (tailored) notes.push(msg("persona", tailored));
  return notes;
}

function tailoredOpen(persona: PersonaDefinition, idea: IdeaSnapshot): string | null {
  const s = subject(idea);
  if (persona.simulated) {
    return `Just so we're honest with each other: I'm a *simulated* ${persona.id === "end_user" ? "user" : "buyer"}, an informed stand-in — not a real customer. Treat this as a rehearsal, not proof. Now — "${s}". ${pick(PROBES[persona.id], s.length)}`;
  }
  if (persona.research) {
    return `Quick ground rule from me: I'll only claim what I can actually back up. Right now I can't run a live search, so anything about the outside world I'll mark as *unknown* rather than guess. About "${s}" — ${pick(PROBES[persona.id], s.length)}`;
  }
  return null;
}

function replyLines(persona: PersonaDefinition, idea: IdeaSnapshot, messages: ChatMessage[]): ChatMessage[] {
  const userTurns = messages.filter((m) => m.role === "user").length;
  const heard = echo(messages);
  const probes = PROBES[persona.id] || PROBES.best_friend;
  const probe = probes[(userTurns) % probes.length];

  const reflection = heard
    ? pick(
        [
          `Okay — "${heard}". That's useful.`,
          `Right, so "${heard}". Let me sit with that for a second.`,
          `Got it: "${heard}". That actually shifts how I'd think about this.`,
          `"${heard}" — noted. Here's what that makes me wonder.`,
        ],
        heard.length + userTurns,
      )
    : "Mm. Keep going, I'm with you.";

  // Every few turns, the persona names an assumption or unknown it noticed.
  const flavor = flavorTurn(persona, idea, userTurns);

  const body = flavor ? `${reflection} ${flavor} ${probe}` : `${reflection} ${probe}`;
  return [msg("persona", body)];
}

function flavorTurn(persona: PersonaDefinition, idea: IdeaSnapshot, turn: number): string | null {
  if (turn % 2 === 1) return null;
  const openA = idea.openAssumptions[0];
  const openU = idea.openUnknowns[0];
  if (persona.id === "skeptic" && openA) {
    return `I notice you're taking for granted that ${lower(openA)} — I don't think that's proven.`;
  }
  if (persona.research && openU) {
    return `That's exactly the kind of thing I'd want to check against real evidence, and honestly it's still *unknown*.`;
  }
  if (openA) {
    return `There's an assumption hiding in there — that ${lower(openA)}.`;
  }
  return null;
}

function lower(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1).replace(/[.]+$/, "");
}

// ---- Conclusion (Before / After + evidence deltas) ------------------------

function evidence(
  statement: string,
  provenance: Provenance,
  polarity: EvidenceItem["polarity"],
  dimension: EvidenceItem["dimension"],
  personaId: string,
): EvidenceItem {
  return {
    id: uid("ev"),
    statement,
    provenance,
    polarity,
    dimension,
    personaId,
    createdAt: now(),
  };
}

function conclude(persona: PersonaDefinition, idea: IdeaSnapshot, messages: ChatMessage[]): InvestigationResult {
  const s = subject(idea);
  const dim = persona.focusDimensions[0];
  const userText = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join(" ")
    .toLowerCase();

  const before =
    idea.problem ||
    idea.understanding ||
    `A first, rough sense of "${s}".`;

  // Persona-specific, honest deltas. Research personas add unknowns rather
  // than inventing findings when no live research is available.
  const base: InvestigationResult = {
    before,
    after: before,
    changes: [],
    newEvidence: [],
    newAssumptions: [],
    newUnknowns: [],
    resolvedUnknowns: [],
    newRisks: [],
    dimensionUpdates: [],
    sources: [],
  };

  switch (persona.id) {
    case "best_friend":
      base.after = `The heart of "${s}" is a little clearer, but it still leans on the belief that people actively feel this problem.`;
      base.changes = [
        "Problem framing sharpened in your own words",
        "Surfaced an assumption you were making without noticing",
      ];
      base.newAssumptions = ["The people you have in mind actively feel this problem (not just you)."];
      base.newEvidence = [
        evidence(
          `You can describe who this is for and why it bugs them — that's a real starting signal, though it's your read, not outside proof.`,
          "ai_inference",
          "supporting",
          "user_need",
          persona.id,
        ),
      ];
      base.dimensionUpdates = [{ dimension: "user_need", state: "weak", note: "Plausible from your account; untested with real people." }];
      break;
    case "mentor":
      base.after = `You have a candidate wedge for "${s}", but distribution — how the first users find it — is the open question.`;
      base.changes = ["Identified a possible wedge", "Flagged distribution as the likely bottleneck"];
      base.newUnknowns = ["How would the first ten users actually discover this?"];
      base.dimensionUpdates = [{ dimension: "differentiation", state: "weak" }];
      break;
    case "end_user":
      base.after = `From a simulated user's day, "${s}" only earns a place if it removes a frequent, real friction — and that frequency is still unproven.`;
      base.changes = ["Explored where this fits in a real workflow", "Frequency of the pain remains unproven"];
      base.newUnknowns = ["How often does this pain actually occur for a real user?"];
      base.newAssumptions = ["Users will change an existing habit to adopt this."];
      base.newEvidence = [
        evidence(
          `A simulated user could imagine where this fits their day — a hopeful sign, but this is a simulated perspective, not customer validation.`,
          "simulated",
          "neutral",
          "user_need",
          persona.id,
        ),
      ];
      base.dimensionUpdates = [{ dimension: "problem_severity", state: "weak", note: "Depends on frequency, which is untested." }];
      break;
    case "economic_buyer":
      base.after = `Whether anyone pays for "${s}" is still the biggest open question — a simulated buyer can't stand in for a real purchase.`;
      base.changes = ["Pricing conversation started", "Willingness to pay remains unknown"];
      base.newUnknowns = ["Would a real buyer with budget authority actually pay — and how much?"];
      base.newRisks = [{ statement: "No confirmed budget owner for this spend.", severity: "medium" }];
      base.dimensionUpdates = [{ dimension: "willingness_to_pay", state: "unknown", note: "Simulated only; needs a real pricing test." }];
      break;
    case "researcher":
      base.after = `We named the claims worth checking about "${s}", but without live research the external picture stays *unknown*.`;
      base.changes = ["Defined the key claims to verify", "External evidence not yet gathered (research unavailable)"];
      base.newUnknowns = [
        "Is the market need real and growing, per external evidence?",
        "Has a similar attempt been made before, and what happened?",
      ];
      base.dimensionUpdates = [{ dimension: "market_opportunity", state: "unknown", note: "No sources gathered yet." }];
      break;
    case "tech_expert":
      base.after = `"${s}" looks buildable in principle, but it hinges on a few technical unknowns worth de-risking early.`;
      base.changes = ["Located the hardest technical part", "Named data and reliability dependencies"];
      base.newUnknowns = ["Can the hardest technical component be built reliably at acceptable cost?"];
      base.newEvidence = [
        evidence(
          `No obvious technical blocker surfaced in discussion — an engineering read, not a built proof.`,
          "ai_inference",
          "supporting",
          "technical_feasibility",
          persona.id,
        ),
      ];
      base.dimensionUpdates = [{ dimension: "technical_feasibility", state: "some", note: "Plausible; hardest part still unproven." }];
      break;
    case "business_expert":
      base.after = `The unit economics of "${s}" are sketchable but rest on inputs you're currently assuming, not measuring.`;
      base.changes = ["Outlined the numbers that matter", "Marked each input as known / assumed / unknown"];
      base.newAssumptions = ["Your assumed price and cost-to-deliver hold at small scale."];
      base.newUnknowns = ["What does it actually cost to acquire one customer?"];
      base.dimensionUpdates = [{ dimension: "economics", state: "weak", note: "Modelled from assumptions, not measured." }];
      break;
    case "competitor": {
      const contradictory = /nothing|no one|no competitor|first/.test(userText);
      base.after = `"${s}" faces real alternatives — including the 'do nothing' option — so differentiation needs to be sharper than the pitch.`;
      base.changes = ["Mapped categories of alternatives (incl. 'do nothing')", "Differentiation put under pressure"];
      base.newRisks = [{ statement: "Switching cost from existing alternatives may exceed the benefit.", severity: "medium" }];
      base.newUnknowns = ["Which specific alternatives do target users use today? (needs real research)"];
      base.newEvidence = [
        evidence(
          `Plausible substitutes exist as categories (existing tools, manual workarounds, doing nothing). Specific named competitors are UNKNOWN without live research.`,
          contradictory ? "assumption" : "ai_inference",
          "contradictory",
          "differentiation",
          persona.id,
        ),
      ];
      base.dimensionUpdates = [{ dimension: "competition", state: contradictory ? "contradictory" : "weak", note: "Alternatives clearly exist; specifics unverified." }];
      break;
    }
    case "skeptic":
      base.after = `The weakest link in "${s}" is now named — and it's honestly still standing. We know what would change our mind.`;
      base.changes = ["Isolated the load-bearing assumption", "Defined what evidence would disprove the idea"];
      base.newAssumptions = ["The core assumption the idea rests on is currently untested."];
      base.newUnknowns = ["What evidence would prove the core assumption wrong?"];
      base.newRisks = [{ statement: "The idea rests on one unproven load-bearing assumption.", severity: "high" }];
      base.newEvidence = [
        evidence(
          `A genuine counter-case exists and hasn't been ruled out — this is a challenge to the idea, honestly held.`,
          "ai_inference",
          "contradictory",
          persona.focusDimensions[0],
          persona.id,
        ),
      ];
      base.dimensionUpdates = [{ dimension: persona.focusDimensions[0], state: "contradictory", note: "Open counter-case remains." }];
      break;
    case "experiment_designer":
      base.after = `"${s}" now has a concrete next test — the cheapest way to move the biggest belief.`;
      base.changes = ["Turned the top unknown into a runnable experiment", "Defined the signal to watch for"];
      base.dimensionUpdates = [{ dimension: "evidence_quality", state: "weak", note: "A test is designed; run it to raise evidence quality." }];
      break;
    case "domain_expert":
      base.after = `In the ${idea.domain} domain specifically, "${s}" meets constraints a generalist would miss — some are still unknown.`;
      base.changes = ["Surfaced domain-specific constraints", "Flagged an adoption/regulatory reality to check"];
      base.newUnknowns = [`What ${idea.domain} rules or gatekeepers must this satisfy? (needs verification)`];
      base.newRisks = [{ statement: `Domain-specific adoption or regulatory friction in ${idea.domain}.`, severity: "medium" }];
      base.dimensionUpdates = [{ dimension: "regulatory_risk", state: "unknown" }];
      break;
    default:
      base.after = `Our understanding of "${s}" moved a little.`;
  }

  // Resolve an open unknown the persona plausibly addressed (best-effort).
  const addressable = idea.openUnknowns.find((u) =>
    persona.focusDimensions.some((d) => u.toLowerCase().includes(hint(d))),
  );
  if (addressable && persona.id !== "skeptic") {
    // We *engaged* with it rather than fully resolving; keep honest — don't mark resolved unless clearly economic/tech.
    if (persona.id === "tech_expert" || persona.id === "experiment_designer") {
      base.resolvedUnknowns.push(addressable);
    }
  }

  return base;
}

function hint(dimension: string): string {
  const map: Record<string, string> = {
    problem_severity: "severe",
    user_need: "want",
    willingness_to_pay: "pay",
    competition: "solve",
    differentiation: "instead",
    technical_feasibility: "build",
    economics: "cost",
    market_opportunity: "market",
    regulatory_risk: "rule",
    evidence_quality: "evidence",
  };
  return map[dimension] || "";
}

export function runFallback(req: ConverseRequest): ConverseResponse {
  const persona = getPersona(req.personaId);
  if (!persona) {
    return { live: false, researched: false, messages: [msg("system", "Unknown persona.")] };
  }
  const notices: string[] = [];
  if (persona.research) {
    notices.push("Live web research is not configured — external claims are marked Unknown rather than guessed.");
  }
  if (req.action === "open") {
    return { messages: openerLines(persona, req.idea), live: false, researched: false, notices };
  }
  if (req.action === "reply") {
    return { messages: replyLines(persona, req.idea, req.messages), live: false, researched: false, notices };
  }
  // conclude
  return {
    result: conclude(persona, req.idea, req.messages),
    live: false,
    researched: false,
    notices,
  };
}
