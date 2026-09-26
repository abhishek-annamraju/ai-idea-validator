/**
 * An investigator you created, without the live model: they open with their
 * own card, then think with you through their mission and lenses, as hard as
 * you asked them to challenge. Never a verdict, never an invented fact.
 */
import { uid, now } from "../id";
import { inferFace, varyFace } from "../buddies";
import { displayName, missionSpoken, normalizeInvestigatorSnapshot, type Goal, type InvestigatorSpec, type OutputKey, type Thinking } from "../investigators";
import type { ChatMessage, InvestigationResult } from "../types";
import type { ConversationSuggestion, ConverseRequest } from "./contract";

const GOAL_BEATS: Record<Goal, string[]> = {
  problem: ["Before anything else: how often does this problem actually happen, and what does it cost when it does?", "Who feels this most, and what do they do about it today?"],
  customers: ["Who's the first person who'd genuinely miss this if it disappeared?", "What are they using instead right now, and what do they hate about it?"],
  solution: ["Say the problem back to me without mentioning your solution. Does the solution still follow?", "What's the part of your solution that does the real work? Everything else might be decoration."],
  opportunities: ["What if the interesting customer isn't the one you started with?", "Who else has almost the same problem, in a completely different setting?"],
  product: ["What's the smallest thing you could put in front of someone this month?", "Which feature would you cut first if you had to launch in two weeks?"],
  business: ["Who pays, and what would make them pay again next month?", "Where does the money leak between signing a customer and them getting value?"],
  risks: ["What's the single thing that would kill this fastest?", "If this fails in a year, what's the most likely reason?"],
  contradictions: ["Earlier you said one thing about your users; the research suggests another. Which is it?", "What evidence would make you drop this idea? If nothing would, that's worth noticing."],
  fundraising: ["What's the one number an investor will ask about first, and do you know it?", "Why now? What changed that makes this possible today and not five years ago?"],
  launch: ["What has to be true on launch day for this to be a success?", "Who are your first ten users, by name if you can?"],
  explore: ["Let's not judge it yet. What's the most ambitious version of this?", "What's the weirdest way someone might use it?"],
};

const LENS_BEATS: Partial<Record<Thinking, string>> = {
  evidence: "What do we actually know here, and what do we just hope?",
  first_principles: "Strip it back: what's the fundamental job someone's hiring this for?",
  customer: "Walk me through their Tuesday. Where exactly does this show up?",
  systems: "Who else is affected if this works? Someone usually loses when something else wins.",
  financial: "Follow the money for a second. Who pays, how much, and how often?",
  technical: "What's the hardest bit to build, honestly?",
  operational: "What happens on a Monday morning when something goes wrong? Who fixes it?",
  contrarian: "Let me take the other side: why might the obvious answer here be wrong?",
  risk: "What's most likely to break first?",
  opportunity: "What could make this bigger than you planned?",
  long_term: "Where does this go in five years if it works?",
  short_term: "What can you learn in the next two weeks?",
  second_order: "And then what? What happens after the first effect?",
  probabilistic: "How sure are you, really? Put a rough likelihood on it.",
  experimental: "What's the cheapest way to find out?",
};

const LEAD_IN = {
  gentle: ["Can I ask something?", "Here's a thought, see if it fits.", "That's a good start."],
  balanced: ["Okay.", "Fair.", "Interesting."],
  tough: ["I'm not convinced yet.", "Hold on.", "That's a big assumption."],
  relentless: ["I don't buy that yet.", "Prove it.", "No, keep going: that's not an answer yet."],
} as const;

const DISCONFIRM = "And what's the evidence that would prove you wrong? Let's go looking for that too.";
const EXPERIMENT_LINES = [
  "Cheapest way to find out: talk to five people who'd use it this week and watch what they do, not what they say.",
  "Here's a test for this week: fake the core step by hand for two people and see if they come back.",
  "Try this: put up a one-page description with a sign-up button and see who actually clicks.",
];
const CHANGED_MIND = "Actually, I was wrong about something earlier. What you've said changes my view a bit. Let me note that.";

const say = (content: string, face: string, speaker = "nox"): ChatMessage => ({ id: uid("m"), role: "persona", content, speaker, emotion: face, createdAt: now() });

function faced(lines: string[], history: ChatMessage[]): ChatMessage[] {
  let last = [...history].reverse().find((m) => m.speaker === "nox")?.emotion ?? "";
  return lines.map((t) => {
    let face = inferFace("nox", t);
    if (face === last) face = varyFace("nox", face, [last]);
    last = face;
    return say(t, face);
  });
}

export function investigatorOffline(req: ConverseRequest, spec: InvestigatorSpec): { messages: ChatMessage[]; suggestion?: ConversationSuggestion } {
  const name = displayName(spec);
  const goals = spec.mission.goals.length ? spec.mission.goals : (["problem"] as Goal[]);
  const leads = spec.conversation.drive === "investigator";
  if (req.action === "open") {
    const lens = spec.thinking[0] ? LENS_BEATS[spec.thinking[0]] : undefined;
    const hello = spec.card?.openers?.[0] || `Hey, I'm ${name}. ${missionSpoken(spec)}${lens ? ` ${lens}` : ""}`;
    const first = GOAL_BEATS[goals[0]][0];
    return { messages: faced([hello, leads ? `Here's where I want to start. ${first}` : first], []) };
  }
  if (req.action === "farewell") {
    const parting = spec.investigation.experiments !== "never" ? "Go find the cheapest way to test the riskiest bit. 👋" : "Keep pulling on that thread. 👋";
    return { messages: faced([`Good talk. ${parting}`], req.messages) };
  }
  const said = (t: string) => req.messages.some((m) => m.role === "persona" && m.content.includes(t));
  const userTurns = req.messages.filter((m) => m.role === "user").length;
  const pool = [...goals.flatMap((g) => GOAL_BEATS[g]), ...spec.thinking.map((t) => LENS_BEATS[t]).filter(Boolean)] as string[];
  const fresh = pool.filter((b) => !said(b));
  const beat = fresh[0] ?? pool[userTurns % pool.length];
  const lead = LEAD_IN[spec.personality.challenge][userTurns % 3];
  const lines = [`${lead} ${beat}`];
  if (spec.investigation.disconfirming === "always" && userTurns % 2 === 0 && !said(DISCONFIRM)) lines.push(DISCONFIRM);
  else if (spec.investigation.experiments === "frequently") {
    const test = EXPERIMENT_LINES.find((t) => !said(t));
    if (test) lines.push(test);
  }
  if (spec.conversation.canChangeMind && userTurns === 4 && !said(CHANGED_MIND)) lines.push(CHANGED_MIND);
  const stop = userTurns === 7 || (userTurns > 7 && !fresh.length);
  if (stop) lines.push("I think we've found what matters most here. Want to see what changed?");
  return {
    messages: faced(lines.slice(0, 3), req.messages),
    suggestion: stop ? { kind: "pause", reason: "We've covered what this investigator came to look at." } : undefined,
  };
}

/** The wrap-up from the conversation itself (offline). */
export function investigatorConclude(req: ConverseRequest, spec: InvestigatorSpec): InvestigationResult {
  const name = displayName(spec);
  const user = req.messages.filter((m) => m.role === "user").map((m) => m.content.trim()).filter(Boolean);
  // What you claimed (not what you asked), and the questions they left you with (just the question).
  const claims = user.filter((t) => !/\?\s*$/.test(t));
  const asked = [
    ...new Set(
      req.messages
        .filter((m) => m.role === "persona")
        .map((m) => m.content.match(/[^.!?]*\?/g)?.pop()?.trim() ?? "")
        .filter((q) => q.length > 12),
    ),
  ];
  const clip = (t: string, n = 140) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);
  const byKey: Partial<Record<OutputKey, string[]>> = {
    insights: claims.slice(-2).map((t) => `You said: "${clip(t, 100)}"`),
    assumptions: claims.filter((t) => /\b(will|would|always|everyone|nobody|definitely|obviously)\b/i.test(t)).map((t) => `"${clip(t, 100)}" (untested)`),
    unknowns: asked.slice(-3),
    questions: asked.slice(-3),
    contradictions: ["Nothing proven either way yet: this was a conversation, not evidence."],
    risks: ["The riskiest assumption named in this conversation is still untested."],
    experiments: [EXPERIMENT_LINES[0].replace(/^Cheapest way to find out: /, "").replace(/^./, (c) => c.toUpperCase())],
    next_actions: ["Pick the one question above that would change your mind most, and test it first."],
    opportunities: claims.filter((t) => /\b(also|could|what if|another)\b/i.test(t)).map((t) => `Worth a look: "${clip(t, 100)}"`),
    customer_hypotheses: claims.filter((t) => /\b(customer|user|people|they)\b/i.test(t)).map((t) => `Hypothesis: "${clip(t, 100)}"`),
  };
  const sections = (spec.outputs.items.length ? spec.outputs.items : (["insights", "questions"] as OutputKey[])).map((key) => ({ key, items: byKey[key] ?? [] }));
  const talked = user.length > 0;
  const snapshot = talked
    ? normalizeInvestigatorSnapshot(spec, {
        takeaway: `${missionSpoken(spec).replace(/^I'm here to /, `${name} came to `).replace(/^I'm here to help with this: /, `${name} came to help with: `)} What's below is from this conversation; nothing is proven yet.`,
        sections,
        next: asked[asked.length - 1] ? `Find out: ${asked[asked.length - 1]}` : "Test the riskiest assumption first.",
      })
    : undefined;
  return {
    before: req.idea.headline ? `"${req.idea.headline}", before ${name} looked at it.` : `Your idea, before ${name} looked at it.`,
    after: talked ? `${name} pushed on it from their own angle; what's left to find out is clearer.` : "Not much changed: you only said hello.",
    changes: talked ? [`Looked at it through ${name}'s lens`, "Named what's still untested"] : [],
    newEvidence: [],
    newAssumptions: (byKey.assumptions ?? []).slice(0, 3),
    newUnknowns: asked.slice(-3),
    resolvedUnknowns: [],
    newRisks: [],
    dimensionUpdates: [],
    sources: [],
    investigatorSnapshot: snapshot,
  };
}

