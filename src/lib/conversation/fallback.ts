import { isInvestigatorId, resolvePersona } from "../investigators";
import { investigatorConclude, investigatorOffline } from "./investigatorOffline";
import { getPersona, type PersonaDefinition } from "../personas";
import { uid, now } from "../id";
import type {
  ChatMessage,
  DimensionKey,
  EvidenceItem,
  InvestigationResult,
  Provenance,
} from "../types";
import type { ConversationSuggestion, ConverseRequest, ConverseResponse, IdeaSnapshot } from "./contract";
import type { Expression, IYER_FACES, REMY_FACES } from "../buddies";
import { tableConclude, tableOffline } from "./tableOffline";
import { duoConclude, duoOffline } from "./duoOffline";
import { customerOffline } from "./customerOffline";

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
  end_user: [
    "Walk me through my actual day. Where does this sneak in — and what am I doing the second before? ⏱️",
    "What am I using right now instead? And 'nothing / a sticky note / sheer willpower' totally counts.",
    "How often does this even happen to me? Daily-annoying and once-a-quarter-annoying are very different animals.",
    "What makes me rage-quit this in week two? Be specific, I'm a fickle creature.",
  ],
  economic_buyer: [
    "Give me a number. Per seat, per month, per outcome — anything I can actually react to. 💸",
    "Whose budget is this coming out of, and what do they stop paying for to pay for you?",
    "What's my return, in something I can measure, and how long till I see it?",
    "My cheapest 'good enough' alternative is sitting right there being cheap. Why not that?",
  ],
  researcher: [
    "What's the one claim you'd most want checked against the cold hard real world? 🔬",
    "Is this trend actually real and growing, or are we just… hoping? Let's not blur those.",
    "Has someone tried a version of this before? What happened to them is free evidence.",
    "What would count as real evidence here — versus a hopeful anecdote in a nice font?",
  ],
  cofounder: [
    "What's the genuinely hard part — the bit that stops this being a weekend hack? 🧩",
    "Where's the data coming from, and who has a very bad day when it's wrong?",
    "Build it, buy it, or duct-tape existing pieces together — which is this, honestly?",
    "What has to work every single day, no drama, for people to trust it?",
  ],
  investors: [
    "Three numbers. Just three, the ones this lives or dies on. Go. 📈",
    "After it's built, what does it cost you to deliver this one more time?",
    "At what price does a customer feel it's a steal — and at what price does your math actually survive?",
    "How do you get one customer, and roughly what does getting them cost?",
  ],
  competitor: [
    "What are people using instead today? And yes, 'a spreadsheet and stubbornness' is a competitor. 😏",
    "Why is switching to you worth the hassle? Switching is genuinely annoying for people.",
    "If a big incumbent copied your best feature next quarter — what's left that's actually yours?",
    "Who already owns your customer's attention? Because you're renting space in their head.",
  ],
  skeptic: [
    "Name the one belief this whole thing is balanced on. 🎯 I'm going to try to knock it over.",
    "Who would never buy this — and why is that crowd bigger than you'd like to admit?",
    "What's the boring, ugly thing that already solves 80% of this for free?",
    "What single piece of evidence, if you found it, would make you walk away? Let's go find it.",
  ],
  experiment_designer: [
    "Forget certainty. What's the ONE thing we most need to learn next? 🧪",
    "What could you put in front of a real person in a few days — not the finished thing, just enough to get a flinch or a 'yes'?",
    "What result would genuinely change your mind — in either direction?",
    "Could we fake the hardest part and see if anyone bites, before building the real thing? 😈",
  ],
  domain_expert: [
    "Which bit of this rubs up against how the work actually gets done, messily, in real life?",
    "There are unwritten rules here outsiders faceplant on. Which one are you least sure about? 🧬",
    "Who in this field has to say 'yes' before this ever reaches a real user?",
    "What's blindingly obvious to insiders here that would genuinely surprise you?",
  ],
};


// Things a real person would *say* rather than ask — used so chats don't feel like an interview.
const TAKES: Record<string, string[]> = {
  end_user: [
    "Real talk from my side of the desk: I don't adopt tools, I adopt shortcuts. If it's not faster than my ugly workaround on day one, I'm out. 🙃",
    "The bar isn't 'better'. The bar is 'better enough that I bother changing'.",
  ],
  economic_buyer: [
    "From where I sit, 'nice to have' is a polite way of saying 'no budget'. 💸",
    "If I can't explain the return to my boss in one sentence, it doesn't get bought. That's the whole game.",
  ],
  researcher: [
    "Rule of thumb I live by: a strong opinion without a source is just a vibe with confidence. 🔬",
    "Prior attempts are gold — somebody already paid tuition on this lesson.",
  ],
  cofounder: [
    "My gut says the hard part isn't the part you're excited about. It's usually the boring plumbing. 🔧",
    "Most things are buildable. The question is whether they keep working on a random Tuesday at 2am.",
  ],
  investors: [
    "If the numbers only work at huge scale, they don't really work yet. 📉",
    "Cheap customers who stick around beat expensive ones who churn. Every single time.",
  ],
  competitor: [
    "Your biggest competitor is probably 'meh, the current way is fine'. 😏",
    "Switching costs are sneaky — people stay with bad tools because learning a new one is effort.",
  ],
  skeptic: [
    "I'll say the quiet part: most ideas die from nobody caring, not from someone copying them. ☠️",
    "Enthusiasm isn't evidence. To be fair, neither is my skepticism.",
  ],
  experiment_designer: [
    "The best experiments are slightly embarrassing. If you're proud of it, you over-built it. 🧪",
    "One real 'yes' from a stranger beats a hundred 'sounds cool' from friends.",
  ],
  domain_expert: [
    "In this field, the workflow *is* the product. Fit into it or get politely ignored. 🧬",
    "Insiders can smell 'built by an outsider' from a mile away. It's always the little details.",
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
  const probes = PROBES[persona.id] || PROBES.end_user;
  const probe = probes[userTurns % probes.length];

  const reflection = heard
    ? pick(
        [
          `Okay — "${heard}". I like that. 🙂`,
          `Right, "${heard}". Let me sit with that a sec.`,
          `Got it: "${heard}". That actually nudges how I'd think about this.`,
          `"${heard}" — noted. Here's the itch that gives me.`,
          `Hmm, "${heard}". Interesting choice. 👀`,
        ],
        heard.length + userTurns,
      )
    : "Mm-hm. Keep going, I'm with you.";

  // Every few turns, the persona names an assumption or unknown it noticed.
  const flavor = flavorTurn(persona, idea, userTurns);
  const first = flavor ? `${reflection} ${flavor}` : reflection;

  // Real conversations aren't a string of questions: every third turn, share a take instead.
  const takes = TAKES[persona.id];
  const second = userTurns % 3 === 2 && takes ? pick(takes, userTurns) : probe;
  return [msg("persona", first), msg("persona", second)];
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


// ---- The buddies: two friends talking with you (and each other) -----------

type Line = { speaker: "kai" | "maya"; emotion: Expression; text: string };

function line(l: Line): ChatMessage {
  return msg("persona", l.text, { speaker: l.speaker, emotion: l.emotion });
}

function lowerNoPunct(s: string): string {
  return lower(s).replace(/[?.!]+$/, "");
}

/** How a friend would refer to your idea out loud: the first few words, not the whole pitch. */
function nickname(idea: IdeaSnapshot): string {
  const words = subject(idea).replace(/[.!?]+$/, "").split(/\s+/);
  return words.length <= 6 ? words.join(" ") : `${words.slice(0, 5).join(" ")}…`;
}

function buddyOpen(idea: IdeaSnapshot): ChatMessage[] {
  const s = nickname(idea);
  // They've just arrived at your place — both say hi, in whichever order.
  const variants: Line[][] = [
    [
      { speaker: "kai", emotion: "wave", text: `Okay, we're here. I brought food 🍲 — and I've been chewing on your "${s}" thing the whole way over.` },
      { speaker: "kai", emotion: "sideeye", text: "Verdict so far: suspicious, but hungry to hear more. 🤨" },
      { speaker: "maya", emotion: "dreamy", text: "Ignore him 💐 I like the core of it. I just want to know how it would actually work under the hood. Tell us how you landed on it." },
    ],
    [
      { speaker: "maya", emotion: "wave", text: "Hiii 👋 flowers for you, questions for later." },
      { speaker: "kai", emotion: "smug", text: `So… "${s}". 😏 I already have opinions. Go on, sell me on it.` },
    ],
  ];
  return pick(variants, s.length).map(line);
}

/** You're off to meet the mentor: one goodbye each, with a parting nudge. */
function buddyFarewell(idea: IdeaSnapshot): ChatMessage[] {
  const s = nickname(idea);
  const lines: Line[] = [
    { speaker: "kai", emotion: "wave", text: `Go on then 👋 Ask them who'd actually pay for "${s}". Report back. 😏` },
    { speaker: "maya", emotion: "hug", text: "Good luck! You've got this ✨ Tell us everything after 🫶" },
  ];
  return lines.map(line);
}

function buddyReply(idea: IdeaSnapshot, messages: ChatMessage[]): ChatMessage[] {
  const turn = Math.max(0, messages.filter((m) => m.role === "user").length - 1);
  const assumption = idea.openAssumptions[turn % Math.max(1, idea.openAssumptions.length)];
  const unknown = idea.openUnknowns[turn % Math.max(1, idea.openUnknowns.length)];

  // Three friends talking: sometimes one of them answers, sometimes both, in any
  // order. Kai checks how real people would behave; Maya checks whether it can
  // actually work, technically and logically.
  const beats: Line[][] = [
    // Kai: what do people do today instead? Maya: the technical hard part
    [
      { speaker: "kai", emotion: "sideeye", text: "Hmm, but would people actually do that? Whatever they do right now instead is what you're really up against. 😏" },
      { speaker: "maya", emotion: "nerd", text: "And technically, yes, it's buildable. But you're making a few assumptions about the data, and that's the part I'd want to see. 🤔" },
    ],
    // Maya flags an assumption, Kai gloats, Maya corrects him
    [
      assumption
        ? { speaker: "maya", emotion: "hmm", text: `Wait, let's slow down. You're taking for granted that ${lowerNoPunct(assumption)}. Let's not accidentally turn that into a fact.` }
        : { speaker: "maya", emotion: "think", text: "Wait, let's slow down — what's that based on? Something you've seen, or a hunch?" },
      { speaker: "kai", emotion: "smug", text: "Thank you. 👆" },
    ],
    // Maya questions the tech, Kai the behaviour change
    [
      { speaker: "maya", emotion: "study", text: "Okay, there's something interesting here. But what problem does the AI actually solve that a simple rule wouldn't? 🤔" },
      { speaker: "kai", emotion: "sip", text: "Clever isn't the same as needed. People don't change habits because something's clever. ☕" },
    ],
    // Kai is reluctantly won over, Maya enjoys it
    [
      { speaker: "kai", emotion: "amazed", text: "Huh. That's actually… not stupid." },
      { speaker: "kai", emotion: "awkward", text: "Fine. I hate that I like this. 🙄" },
    ],
    // Kai's friction check, Maya: possible vs feasible, and who should check it
    [
      { speaker: "kai", emotion: "nervous", text: "Be honest — are we building a spaceship to solve a bicycle problem here? Who does the extra step on a busy day? 🚀🚲" },
      unknown
        ? { speaker: "maya", emotion: "nerd", text: `He's being dramatic. Possible isn't the same as practical, though, and we genuinely don't know ${lowerNoPunct(unknown)}. That's one for the research triplets.` }
        : { speaker: "maya", emotion: "nerd", text: "He's being dramatic. But I could build a version of this, and I'm not convinced that's the hard part. That's one for the research triplets." },
    ],
    // Maya encourages after a hole is found
    [
      { speaker: "maya", emotion: "hug", text: "Hey — finding a hole in the idea isn't failing. That's literally why we're talking. 🫶" },
      { speaker: "kai", emotion: "thumbsup", text: "Fair. 👍" },
    ],
  ];
  return beats[(turn + subject(idea).length) % beats.length].map(line);
}

// ---- Remy: your mentor, at the café ------------------------------------------

type RemyFace = keyof typeof REMY_FACES;
type Said = [RemyFace, string];

function remy(lines: Said[]): ChatMessage[] {
  return lines.map(([emotion, text]) => msg("persona", text, { speaker: "remy", emotion }));
}

function remyOpen(persona: PersonaDefinition, idea: IdeaSnapshot): ChatMessage[] {
  const s = nickname(idea);
  if (idea.hasResearch)
    return remy([
      ["warm", "Ah, there you are. ☕ I read your notes, and what the triplets found."],
      ["curious", `I won't summarise it back to you. "${s}": now that we know a bit more, what are we actually trying to figure out?`],
    ]);
  return remy([
    ["warm", "Ah, there you are. ☕ I read your notes on the way to the counter."],
    ["listen", `"${s}", then. ${pick(persona.openers, s.length)}`],
  ]);
}

/** Has Remy already said something like this in this conversation? (He doesn't repeat himself.) */
function alreadySaid(messages: ChatMessage[], pattern: RegExp): boolean {
  return messages.some((m) => m.role === "persona" && pattern.test(m.content));
}

/** His reactions to particular words: the question underneath the question. */
function remyNotices(text: string, messages: ChatMessage[]): Said[] | null {
  const t = text.toLowerCase();
  const every = /\bevery\s+(\w+)|\b(everyone|everybody)\b/.exec(t);
  if (every && !alreadySaid(messages, /wonderfully large/i)) {
    const who = every[1] ? `Every ${every[1]}` : "Everyone";
    return [
      ["laugh", `${who} is a wonderfully large customer segment.`],
      ["curious", "Who exactly are you picturing? One real one."],
    ];
  }
  const absolute = /\b(exactly|always|never|guaranteed?|perfect(ly)?)\b/.exec(t);
  if (absolute && !alreadySaid(messages, /dangerous word/i)) {
    const w = absolute[1];
    return [
      ["hmm", `"${w.charAt(0).toUpperCase() + w.slice(1)}" is a dangerous word. 🙂`],
      ["think", "But let's leave that aside for a second. Why does the person need this at all?"],
    ];
  }
  if (/\b(ai|a\.i\.|llm|gpt|machine learning)\b/.test(t) && !alreadySaid(messages, /same ai capability/i)) {
    return [
      ["explain", "Probably. But here's what I'm curious about."],
      ["curious", "What happens when everyone has access to roughly the same AI capability?"],
    ];
  }
  if (/\bdisrupt/.test(t) && !alreadySaid(messages, /forces someone to change/i)) {
    return [
      ["hmm", "Perhaps."],
      ["think", "What's the part that actually forces someone to change their behaviour?"],
    ];
  }
  if (/\b(sav(e|es|ing)|free up) (time|hours)\b/.test(t) && !alreadySaid(messages, /selling capacity/i)) {
    return [
      ["idea", "And what do they do with that saved time?"],
      ["explain", "Because if the answer is \"more work\", perhaps you're not really selling time. Perhaps you're selling capacity."],
    ];
  }
  if (/\bautomat\w*/.test(t) && !alreadySaid(messages, /and then what happens/i)) {
    return [
      ["thumbsup", "Good."],
      ["idea", "And then what happens, once it's automated? That's the part I'd spend time on."],
    ];
  }
  if (/\b(simple|simply|easy|just)\b/.test(t) && !alreadySaid(messages, /work of fiction/i)) {
    return [
      ["sheepish", "I've spent enough time around government systems to know that \"simple\" is often a fascinating work of fiction."],
      ["think", "What's the least simple part of this, for the person actually using it?"],
    ];
  }
  if (/\bwhy now\b|\b(now|finally) (possible|feasible)\b/.test(t) && !alreadySaid(messages, /sometimes regulatory/i)) {
    return [
      ["explain", "That's actually the question I'd spend some time on."],
      ["idea", "Technology may be enabling it, but that isn't always why something becomes possible. Sometimes the change is economic. Sometimes regulatory. Sometimes behavioural. Which one is happening here?"],
    ];
  }
  if (/\b(i don'?t know|not sure|no idea|haven'?t (thought|checked))\b/.test(t) && !alreadySaid(messages, /perfectly good answer/i)) {
    return [
      ["warm", "That's a perfectly good answer. Most of the interesting questions start there."],
      ["calm", "Give that one a minute."],
    ];
  }
  return null;
}

/** Questions of fact he won't answer from memory. */
const FACT_CHECK = /\b(how many|how big|market size|statistic|percent|%|recent(ly)?|news|latest|is there (a|any) (law|study|company)|has anyone (tried|done))\b/i;

function remyReply(
  persona: PersonaDefinition,
  idea: IdeaSnapshot,
  messages: ChatMessage[],
): { messages: ChatMessage[]; suggestion?: ConversationSuggestion } {
  const turn = Math.max(0, messages.filter((m) => m.role === "user").length - 1);
  const last = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const heard = echo(messages);

  // A question of fact: he says what he'd check, and doesn't pretend to know.
  const researcher = getPersona("researcher");
  if (FACT_CHECK.test(last) && researcher && !alreadySaid(messages, /research question, not a memory question/i)) {
    return {
      messages: remy([
        ["shrug", "I think I've seen something along those lines, but I'd want to verify it rather than rely on my memory."],
        ["explain", "That's a research question, not a memory question."],
      ]),
      suggestion: { kind: "refer", personaId: researcher.id, reason: "Who else is doing this, and what's actually true out there?" },
    };
  }

  // Someone else would help more with this one (once per person).
  for (const r of persona.referrals ?? []) {
    const who = getPersona(r.personaId);
    if (!who || !r.cues.test(last)) continue;
    const name = who.name.replace(/^The /, "the ");
    if (alreadySaid(messages, new RegExp(name, "i"))) continue;
    return {
      messages: remy([
        ["shrug", "I think we've reached the edge of what my general experience can tell you here."],
        ["explain", `"${r.question}" I'd want ${name}'s perspective on that, rather than my guess. No rush, though. We can keep going.`],
      ]),
      suggestion: { kind: "refer", personaId: who.id, reason: r.question },
    };
  }

  const noticed = remyNotices(last, messages);
  if (noticed) return { messages: remy(noticed) };

  // A natural stopping point, now and then, once there's been a proper conversation.
  if (turn >= 5 && turn % 3 === 2) {
    return {
      messages: remy([
        ["calm", "I think we're starting to circle the same question."],
        ["explain", "Another five minutes of us guessing probably won't teach us much. Someone with a different perspective might."],
      ]),
      suggestion: { kind: "pause", reason: "We're starting to circle the same question." },
    };
  }

  const assumption = idea.openAssumptions[turn % Math.max(1, idea.openAssumptions.length)];
  const unknown = idea.openUnknowns[turn % Math.max(1, idea.openUnknowns.length)];
  const beats: Said[][] = [
    [
      ["listen", heard ? `So: "${heard}".` : "Hmm."],
      ["curious", "What's the assumption hiding underneath that?"],
    ],
    assumption
      ? [
          ["think", `I notice we're taking for granted that ${lowerNoPunct(assumption)}.`],
          ["calm", "That's a very reasonable assumption. Which is exactly why I'd like to poke it a little."],
        ]
      : [
          ["think", "Maybe. What would have to be true for that to hold?"],
          ["calm", "Don't answer too quickly."],
        ],
    [
      ["idea", "There's another way of looking at this."],
      ["explain", `Perhaps the product isn't "${nickname(idea)}" itself. Perhaps it's whatever changes for the person once it works. What changes for them?`],
    ],
    [
      ["listen", "Hmm. That's interesting."],
      ["curious", "Let's separate the problem from the solution for a moment. What are we actually trying to figure out here?"],
    ],
    [
      ["think", "Suppose it works exactly as you hope."],
      ["curious", "And then what happens — who actually behaves differently the next morning?"],
    ],
    [
      ["sheepish", "I might be wrong about this, and it's a bit outside my expertise."],
      ["think", `But before deciding anything, I'd want to understand ${unknown ? lowerNoPunct(unknown) : "who feels this problem most, and how often"}.`],
    ],
    [
      ["hmm", "Who loses something if this works?"],
      ["explain", "People rarely resist a good idea. They resist what it costs them."],
    ],
    [
      ["surprised", "Oh. I hadn't thought about it that way."],
      ["point", "Ah. Now we're getting somewhere."],
    ],
  ];
  return { messages: remy(beats[turn % beats.length]) };
}

function remyFarewell(): ChatMessage[] {
  return remy([["warm", "Go on. And don't answer the big question too quickly. ☕"]]);
}

// ---- Dr Iyer: your SME, in her office -------------------------------------------

type IyerFace = keyof typeof IYER_FACES;

function iyer(lines: [IyerFace, string][]): ChatMessage[] {
  return lines.map(([emotion, text]) => msg("persona", text, { speaker: "iyer", emotion }));
}

function iyerOpen(persona: PersonaDefinition, idea: IdeaSnapshot): ChatMessage[] {
  const s = nickname(idea);
  const who = idea.sme?.role ? ` I'm looking at this as ${idea.sme.role}.` : "";
  return iyer([
    ["wink", `Come in. I've read your notes on "${s}".${who}`],
    ["listen", pick(persona.openers, s.length)],
  ]);
}

/** Words she won't let slide. */
const IMPRECISE: [RegExp, (w: string) => [IyerFace, string][]][] = [
  [/\b(all|every|everyone|everybody|any)\s*(\w+)?/i, (w) => [["skeptic", `You said "${w}". That's probably not true. Who exactly?`]]],
  [/\bautomat\w*/i, () => [["doubt", "You said automated. Which part exactly? And who does it today?"]]],
  [/\breal[- ]time\b/i, () => [["hmm", "Real-time sounds impressive. Do we actually need it, or does next morning do the job?"]]],
  [/\b(simply|just|easy|easily)\b/i, (w) => [["wink", `"${w}". In my experience that word hides most of the work.`]]],
];

function iyerReply(
  persona: PersonaDefinition,
  idea: IdeaSnapshot,
  messages: ChatMessage[],
): { messages: ChatMessage[]; suggestion?: ConversationSuggestion } {
  const turn = Math.max(0, messages.filter((m) => m.role === "user").length - 1);
  const last = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const researcher = getPersona("researcher");
  if (FACT_CHECK.test(last) && researcher && !alreadySaid(messages, /triplets can find out/i)) {
    return {
      messages: iyer([
        ["tablet", "That's a number, not an experience. I won't guess it."],
        ["explain", "The triplets can find out. What I can tell you is how it plays out inside, day to day."],
      ]),
      suggestion: { kind: "refer", personaId: researcher.id, reason: "What's actually out there: who's doing this, and what do people say?" },
    };
  }
  for (const r of persona.referrals ?? []) {
    const who = getPersona(r.personaId);
    if (!who || !r.cues.test(last) || alreadySaid(messages, new RegExp(r.question.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"))) continue;
    return {
      messages: iyer([["explain", `"${r.question}" That's worth doing properly, not guessing. But we can keep going first.`]]),
      suggestion: { kind: "refer", personaId: who.id, reason: r.question },
    };
  }
  for (const [re, say] of IMPRECISE) {
    const m = re.exec(last);
    if (m && !alreadySaid(messages, new RegExp(`You said "?${m[0].split(/\s/)[0]}`, "i"))) return { messages: iyer(say(m[0].trim())) };
  }
  if (turn >= 5 && turn % 3 === 2) {
    return {
      messages: iyer([
        ["calm", "We're going round the same point."],
        ["point", "More talk won't settle it. If I were you, I'd go and watch someone who does this work every day. That will."],
      ]),
      suggestion: { kind: "pause", reason: "We're starting to circle the same question." },
    };
  }
  const assumption = idea.openAssumptions[turn % Math.max(1, idea.openAssumptions.length)];
  // A challenge, and (at least every other turn) a direction: she guides, she doesn't just critique.
  const beats: [IyerFace, string][][] = [
    [
      ["calm", "Let's forget your solution for thirty seconds."],
      ["listen", "What are we actually trying to fix, and who loses sleep over it?"],
    ],
    [
      ["explain", "That's how it looks from the outside. Inside, it's a little messier."],
      ["idea", "If I were you, I'd spend a morning with the person who does this work today. Watch where they stop, sigh, or open a spreadsheet. That's where the pain lives."],
    ],
    assumption
      ? [
          ["point", `"${assumption}" isn't a minor detail. If that's wrong, the product changes.`],
          ["explain", "So test that first, before anything gets built: find three people it should be true for, and ask what they did the last time it came up."],
        ]
      : [
          ["point", "That's not a minor implementation detail. That could change the entire product."],
          ["explain", "So settle it first, before anything gets built: find three people it should matter to, and ask what they did the last time it came up."],
        ],
    [
      ["wink", "Never underestimate the spreadsheet. It has survived twenty years of digital transformation."],
      ["explain", "Whatever you build has to fit next to it first, not replace it on day one. Start where the spreadsheet breaks, not where it works."],
    ],
    [
      ["thumbsup", "I'd keep the idea. I'd change the target."],
      ["notes", "In my experience the part that hurts is one step earlier than where people point. Here's where I'd look: the handover, the moment one person passes the work to the next."],
    ],
  ];
  return { messages: iyer(beats[turn % beats.length]) };
}

function iyerFarewell(): ChatMessage[] {
  return iyer([
    ["idea", "Here's your homework: talk to two people who do this work every day, and watch them do it. Build for what you see, not what they tell you."],
    ["wink", "And next time someone says 'automated', ask them which part."],
  ]);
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
    case "buddies":
      base.after = `The heart of "${s}" is a little clearer, but it still leans on the belief that people actively feel this problem.`;
      base.changes = [
        "Kai & Maya poked at your framing — it's sharper in your own words now",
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
      base.after = `You're seeing "${s}" a little differently: the open question is less about the product and more about what has to be true about the people who'd use it.`;
      base.changes = [
        "Remy found an assumption hiding underneath the idea",
        "Looked past the first-order benefit to what happens next",
        "Separated what's worth researching from what's worth guessing",
      ];
      base.newAssumptions = ["The people you have in mind will change their behaviour once this exists."];
      base.newUnknowns = ["What has to be true about the people who'd use this for it to work?"];
      base.newEvidence = [
        evidence(
          `You can say what changes for the person once this works — a sharper framing, though it's your reasoning, not outside proof.`,
          "ai_inference",
          "neutral",
          "user_need",
          persona.id,
        ),
      ];
      base.dimensionUpdates = [{ dimension: "user_need", state: "weak", note: "Clearer framing; behaviour change still untested." }];
      break;
    case "end_user": {
      // Three private calls: each customer's view stays theirs, never "customers think".
      const spoke = (id: string) => messages.some((m) => m.thread === id && m.role === "user");
      const views: [string, string, EvidenceItem["polarity"], DimensionKey][] = [
        ["mira", "Mira (existing solution user) said what she uses today is good enough for most things; switching would have to be clearly better and low-risk.", "contradictory", "differentiation"],
        ["asha", "Asha (AI early adopter) would try it, but kept trying it and paying for it apart.", "neutral", "willingness_to_pay"],
        ["rohan", "Rohan (B2B buyer) separated who would use it from who buys and approves it; security and IT would review it before any purchase.", "neutral", "willingness_to_pay"],
      ];
      const heard = views.filter(([id]) => spoke(id));
      base.after = heard.length
        ? `${heard.length === 1 ? "One private call" : `${heard.length} private calls`} about "${s}": the reactions differ, and no single call is proof of demand.`
        : `The customer calls didn't get far enough to change much about "${s}".`;
      base.changes = heard.length ? ["Heard how different customers react, each in private", "Trying, paying and approving came apart"] : [];
      base.newUnknowns = [
        spoke("mira") && "Would people switch from what they already use, and what would it take?",
        spoke("asha") && "Would early interest turn into paying every month?",
        spoke("rohan") && "Who in a buying organisation signs off, and what would security and IT need?",
      ].filter((x): x is string => Boolean(x));
      base.newAssumptions = spoke("mira") ? ["People will switch from a solution that's already good enough."] : [];
      base.newEvidence = heard.map(([, statement, polarity, dimension]) => evidence(statement, "customer_perspective", polarity, dimension, persona.id));
      base.dimensionUpdates = heard.length ? [{ dimension: "willingness_to_pay", state: "weak", note: "Simulated customer calls only; real conversations needed." }] : [];
      break;
    }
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
    case "cofounder":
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
    case "investors":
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
      base.after = `Seen from inside ${idea.domain || "the field"}, the real problem behind "${s}" is narrower than the pitch, and there's a clearer place to start.`;
      base.changes = ["Separated the real problem from the proposed solution", "Named where the pain actually lives in the workflow", "A concrete first step to take"];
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
    if (persona.id === "cofounder" || persona.id === "experiment_designer") {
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
  const persona = resolvePersona(req.personaId, req.investigator);
  if (!persona) {
    return { live: false, researched: false, messages: [msg("system", "Unknown persona.")] };
  }
  // An investigator you created: their card, mission and lenses, as hard as you asked.
  if (isInvestigatorId(persona.id) && req.investigator) {
    if (req.action === "conclude") return { result: investigatorConclude(req, req.investigator), live: false, researched: false };
    const turn = investigatorOffline(req, req.investigator);
    return { ...turn, live: false, researched: false };
  }
  const notices: string[] = [];
  if (persona.research) {
    notices.push("Live web research is not configured — external claims are marked Unknown rather than guessed.");
  }
  const cast = persona.cast ?? [];
  // The customer panel: one private call at a time, each seeing only its own thread.
  if (persona.panel && req.action !== "conclude") return { messages: customerOffline(req), live: false, researched: false, notices };
  // The Investor Team: four friends at one table.
  // The Potential Cofounders: Arin and Nia on the terrace.
  if (persona.table && persona.cast?.includes("arin")) {
    if (req.action === "conclude") return { result: duoConclude(req, persona.id), live: false, researched: false, notices };
    const turn = duoOffline(req);
    return { messages: turn.messages, table: turn.table, suggestion: turn.suggestion, live: false, researched: false, notices };
  }
  if (persona.table) {
    if (req.action === "conclude") return { result: tableConclude(req, persona.id), live: false, researched: false, notices };
    const turn = tableOffline(req);
    return { messages: turn.messages, table: turn.table, suggestion: turn.suggestion, live: false, researched: false, notices };
  }
  // One person, in person (Remy at the café, Dr Iyer in her office).
  if (cast.length === 1 && req.action !== "conclude") {
    const who = cast[0] === "iyer" ? { open: iyerOpen, bye: iyerFarewell, reply: iyerReply } : { open: remyOpen, bye: remyFarewell, reply: remyReply };
    if (req.action === "open") return { messages: who.open(persona, req.idea), live: false, researched: false, notices };
    if (req.action === "farewell") return { messages: who.bye(), live: false, researched: false, notices };
    return { ...who.reply(persona, req.idea, req.messages), live: false, researched: false, notices };
  }
  const group = cast.length > 1;
  if (req.action === "open") {
    const messages = group ? buddyOpen(req.idea) : openerLines(persona, req.idea);
    return { messages, live: false, researched: false, notices };
  }
  if (req.action === "reply") {
    const messages = group ? buddyReply(req.idea, req.messages) : replyLines(persona, req.idea, req.messages);
    return { messages, live: false, researched: false, notices };
  }
  if (req.action === "farewell") {
    const messages = group
      ? buddyFarewell(req.idea)
      : [msg("persona", "Good luck. Go get 'em 👋 Come back and tell me what you learn.")];
    return { messages, live: false, researched: false, notices };
  }
  // conclude
  return {
    result: conclude(persona, req.idea, req.messages),
    live: false,
    researched: false,
    notices,
  };
}
