import { DOCS_RULE } from "../docs";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { getPersona, UNIVERSAL_RULES, type PersonaDefinition } from "../personas";
import { applyTurnShape, pickTurnShape, turnDirection } from "./turnShape";
import { agendaText, leadDirection } from "./lead";
import { BUDDY_CAST, CAST_BY_ID, castAs, EXPRESSIONS, EXPRESSION_NAMES, hasFace, inferFace, varyFace } from "../buddies";
import { completeJSON, completeText, conversationModel } from "../ai/claude";
import { uid, now } from "../id";
import { DIMENSIONS, type ChatMessage, type DimensionKey, type InvestigationResult } from "../types";
import type { ConversationSuggestion, ConverseRequest, ConverseResponse, IdeaSnapshot } from "./contract";
import { runFallback } from "./fallback";
import { archetypeText, CUSTOMERS, CUSTOMER_IDS, CUSTOMER_RULES, identityText, isCustomerId, type CustomerId } from "../customers";
import { NOTE_GUIDE, TABLE_RULES, TEAM, TEAM_IDS, isTeamId, teamText } from "../investorTeam";
import { NOTE_KINDS, type FounderThesis, type FounderUnknown, type PitchChange, type Source, type TableNote } from "../types";
import {
  DUO_ROSTER,
  brief,
  INVESTOR_ROSTER,
  cleanThesis,
  mergeUnknowns,
  napkinText,
  normalizeBusinessCase,
  normalizeFounderSnapshot,
  normalizeNotes,
  quietNudge,
  trimSpeakers,
  withTableNotes,
  type Roster,
} from "./table";
import { DUO_IDS, DUO_RULES, THESIS_FIELDS, duoText } from "../cofounders";
import { researchEnabled, runResearch } from "../research/webSearch";
import { InvestigatorSnapshotSchema, isInvestigatorId, normalizeInvestigatorSnapshot, resolvePersona, snapshotInstruction } from "../investigators";

/**
 * Live persona reasoning via Claude (official SDK). Every path degrades to the
 * deterministic, honest fallback on any failure, so the app never breaks and
 * never fabricates because a call failed.
 */

function ideaContext(idea: IdeaSnapshot): string {
  return [
    `MODE: ${idea.mode} (${idea.mode === "hobby" ? "lightweight, encouraging, faster" : "rigorous, evidence-heavy, deep"})`,
    `IDEA: ${idea.headline}`,
    idea.pitch && `WHAT THE USER TOLD US, IN THEIR OWN WORDS: "${idea.pitch}"`,
    idea.understanding && `UNDERSTANDING: ${idea.understanding}`,
    idea.problem && `PROBLEM (as the user framed it): ${idea.problem}`,
    idea.solution && `PROPOSED SOLUTION: ${idea.solution}`,
    idea.users && `POSSIBLE USERS: ${idea.users}`,
    idea.domain && `DOMAIN: ${idea.domain}`,
    idea.openAssumptions.length && `OPEN ASSUMPTIONS: ${idea.openAssumptions.join("; ")}`,
    idea.openUnknowns.length && `OPEN UNKNOWNS: ${idea.openUnknowns.join("; ")}`,
    idea.documents && `\n${DOCS_RULE}\n${idea.documents}`,
    idea.knowledge &&
      `\nWHAT'S KNOWN SO FAR (the user's Observatory, past conversations and the research team's report). Use it: build on it, question it, don't repeat it back. Sourced findings cite real sources; everything else is inference, and you never add facts of your own:\n${idea.knowledge}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function systemFor(p: PersonaDefinition, idea: IdeaSnapshot): string {
  return [
    `You are "${p.name}" — ${p.role}. Tone: ${p.tone}.`,
    p.systemPrompt,
    p.domainAdaptive && idea.domain
      ? `For this idea you are a subject-matter expert (SME) in ${idea.domain}: speak from how that field actually works (its workflows, buyers, rules and constraints), and say plainly where your knowledge of it runs out.`
      : "",
    p.simulated
      ? "You are explicitly a SIMULATED perspective, not a real customer. Never let the user mistake this for real validation."
      : "",
    p.research
      ? "You care about evidence. If you cannot verify an external fact from a real source in this turn, mark it clearly as UNKNOWN. Never invent sources, numbers or competitors."
      : "",
    agendaText(agendaOf(p)),
    UNIVERSAL_RULES,
    "\nThe idea under discussion:\n" + ideaContext(idea),
    "\nWrite like you're texting in a chat: short paragraphs, and put a blank line between separate thoughts so each lands as its own message.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** What a persona leads the conversation through. */
function agendaOf(p: PersonaDefinition): string[] {
  return p.agenda ?? p.investigates;
}

function speakerName(m: ChatMessage, names?: PersonaDefinition["castNames"]): string | null {
  return m.speaker ? castAs(m.speaker, names)?.name ?? null : null;
}

/** Chat history → API turns (merging consecutive same-role lines, labelling speakers). */
function toApiMessages(messages: ChatMessage[], opening: string, names?: PersonaDefinition["castNames"]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    const role = m.role === "user" ? "user" : "assistant";
    const name = speakerName(m, names);
    // The face they wore goes along, so the model can see (and not repeat) it.
    const text = name ? `${name}${m.emotion ? ` [${m.emotion}]` : ""}: ${m.content}` : m.content;
    const last = out[out.length - 1];
    if (last && last.role === role && typeof last.content === "string") {
      last.content = `${last.content}\n\n${text}`;
    } else {
      out.push({ role, content: text });
    }
  }
  if (out.length === 0 || out[0].role !== "user") out.unshift({ role: "user", content: opening });
  return out;
}

/**
 * The conversation so far, cache-marked at its end, plus this turn's stage
 * direction after the mark. Every turn's history is then an exact prefix of
 * the next turn's, so Claude can serve it from cache (read at 10% of the
 * price) once it's long enough; the direction changes every turn and so
 * stays outside the cached part. The system prompt (persona + idea) never
 * changes within a conversation and is cached as well.
 */
export function withDirection(messages: Anthropic.MessageParam[], direction: string): Anthropic.MessageParam[] {
  const out = messages.map((m) => ({ ...m }));
  const i = out.length - 1;
  const last = out[i];
  const text = typeof last.content === "string" ? last.content : last.content.map((b) => ("text" in b ? b.text : "")).join("\n\n");
  const marked: Anthropic.TextBlockParam = { type: "text", text, cache_control: { type: "ephemeral" } };
  if (last.role === "user") {
    out[i] = { role: "user", content: direction ? [marked, { type: "text", text: direction }] : [marked] };
  } else {
    out[i] = { role: "assistant", content: [marked] };
    out.push({ role: "user", content: direction || "[Carry on.]" });
  }
  return out;
}

/** Split a reply into 1–3 text-message bubbles so it reads like a chat, not an essay. */
function toBubbles(text: string): ChatMessage[] {
  const parts = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const bubbles: string[] = [];
  for (const p of parts) {
    // fold very short fragments into the previous bubble
    if (bubbles.length && (p.length < 25 || bubbles.length >= 3)) bubbles[bubbles.length - 1] += `\n\n${p}`;
    else bubbles.push(p);
  }
  return bubbles.map((content) => ({ id: uid("m"), role: "persona" as const, content, createdAt: now() }));
}

/** Added after the conversation (not to the system prompt, which stays cacheable) when you're heading off. */
const FAREWELL_DIRECTION = `[Stage direction: the user is heading off now to meet their mentor, Remy, so this is goodbye for today. Say a short, warm goodbye in character, with one last parting thought about the idea (a nudge or a question worth taking to the mentor, never a verdict). Use emojis like 👋 🫶 ✨. Keep it to one short line each.]`;

// ---- Single persona ---------------------------------------------------------

async function singleTurn(p: PersonaDefinition, req: ConverseRequest): Promise<ChatMessage[] | null> {
  const opening = req.idea.hasResearch
    ? "[Stage direction: the user just walked in to talk through their idea with you, straight from the research team. You've read their report (above). Open naturally, in character: say in a clause that you've read it, then start from what matters most in your field — the finding you'd push back on, or the biggest open question. If you're a simulated or research persona, say so honestly in one short clause.]"
    : "[Stage direction: the user just walked in to talk through their idea with you. Open the conversation naturally, in character. If you're a simulated or research persona, say so honestly in one short clause.]";
  const text = await completeText({
    system: systemFor(p, req.idea),
    messages: withDirection(
      toApiMessages(req.action === "open" ? [] : req.messages, opening),
      req.action === "farewell" ? FAREWELL_DIRECTION : req.action === "reply" ? leadDirection(req.messages, undefined, undefined, agendaOf(p)) : "",
    ),
    maxTokens: 1500,
    effort: "low",
    model: conversationModel(),
  });
  return text ? toBubbles(text) : null;
}

// ---- The buddies (group chat) -------------------------------------------------

// Enum-like fields are plain strings: the SDK's converter doesn't enforce enums
// server-side, and one off-list value must not throw away a whole reply. They're
// sanitised in `normalizeBurst` instead.
export const GroupBurst = z.object({
  lines: z.array(
    z.object({
      speaker: z.string().describe('"kai" or "maya"'),
      emotion: z.string().describe(`one of: ${EXPRESSION_NAMES.join(", ")}`),
      text: z.string(),
    }),
  ),
});

/** Clamp a model burst to real cast members, their own faces and 1–`max` non-empty lines. */
export function normalizeBurst(
  lines: z.infer<typeof GroupBurst>["lines"],
  ids: string[] = BUDDY_CAST.map((c) => c.id),
  max = 4,
  /** The conversation so far (or just the face each person wore last in it). */
  history: ChatMessage[] | Record<string, string> = {},
): ChatMessage[] {
  let previous = "";
  const last = Array.isArray(history) ? lastFacesOf(history) : { ...history };
  // The last few faces each person wore: nobody parks on the same two or three.
  const recent = Array.isArray(history) ? recentFacesOf(history) : {};
  const used: Record<string, number> = {};
  return lines
    // A face label echoed from the history ("[smug] …") isn't part of what they said.
    .map((l) => ({ ...l, text: l.text.trim().replace(/^\[[a-z]+\]\s*:?\s*/i, "") }))
    .filter((l) => l.text)
    .slice(0, max)
    .map((l) => {
      const said = l.speaker.trim().toLowerCase();
      const speaker = ids.includes(said) ? said : ids.find((id) => id !== previous) ?? ids[0];
      previous = speaker;
      const asked = l.emotion.trim().toLowerCase();
      let face = hasFace(speaker, asked) ? asked : inferFace(speaker, l.text);
      // Variety: not the face this person just wore, and no face more than twice in one turn.
      const overused = Object.keys(used).filter((f) => used[f] >= 2);
      const mine = recent[speaker] ?? [];
      const worn = mine.filter((f) => f === face).length >= 2;
      if (face === last[speaker] || overused.includes(face) || worn) face = varyFace(speaker, face, [last[speaker], ...overused, ...(worn ? mine : [])]);
      last[speaker] = face;
      recent[speaker] = [...mine, face].slice(-RECENT_FACES);
      used[face] = (used[face] ?? 0) + 1;
      return {
        id: uid("m"),
        role: "persona" as const,
        content: l.text,
        speaker,
        emotion: face,
        createdAt: now(),
      };
    });
}

const RECENT_FACES = 5;

/** The last few faces each person wore in a conversation, oldest first. */
export function recentFacesOf(messages: ChatMessage[], n = RECENT_FACES): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const m of messages) if (m.role === "persona" && m.speaker && m.emotion) out[m.speaker] = [...(out[m.speaker] ?? []), m.emotion].slice(-n);
  return out;
}

/** The face each person wore last in a conversation. */
export function lastFacesOf(messages: ChatMessage[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of messages) if (m.role === "persona" && m.speaker && m.emotion) out[m.speaker] = m.emotion;
  return out;
}

function groupSystem(p: PersonaDefinition, idea: IdeaSnapshot): string {
  const cast = BUDDY_CAST.map(
    (c) =>
      `${c.name} — ${c.occupation}, ${c.role}. ${c.vibe}\nThings ${c.name} might say (tone only — don't overuse them verbatim): ${c.sayings.map((x) => `"${x}"`).join(" · ")}`,
  ).join("\n\n");
  const faces = EXPRESSION_NAMES.map((e) => `- ${e}: ${EXPRESSIONS[e]}`).join("\n");
  return [
    "You write the next turn of a relaxed conversation between the user and their two close friends, who have come over to the user's place to talk through an idea. Three friends hanging out on a sofa — not a panel, not an interview.",
    `The friends:\n\n${cast}`,
    p.systemPrompt,
    `Their dynamic: Kai is the gut check on real-world behaviour ("Hmm, but would people actually do that?"); Maya is the check on whether it can actually work technically and logically ("Okay, but can this actually work the way you're imagining?"). They stay in their own lanes, build on each other and genuinely disagree. She calls him dramatic; he's delighted when she agrees with his pessimism. Kai teases you; Maya encourages you — neither gives you false validation. Don't make them two flavours of the same assistant, and don't let them both make the same point.

Example of the feel (tone reference only — never reuse it):
User: I want to build an AI that predicts how much stock a restaurant needs tomorrow.
Kai: I don't think owners will change their workflow for this. They order from memory and a notebook, and it mostly works. 🙄
Maya: He's being dramatic. But technically we can build it; getting reliable inventory data is the hard part. Who's counting what's actually in the walk-in?
Kai: Nobody, on a Friday. Thank you. Finally, someone appreciates my pessimism.
Maya: I said you had one useful point.`,
    `How to write this turn:
- Not everyone answers every time. Usually just ONE of them replies while the other listens; sometimes the other only chips in with a tiny reaction ("fair 😂", "oh no 😬", "🙄", "ok that's actually good 👀"); only now and then do both make a point. No fixed order, no taking turns. Follow any "[This turn: …]" direction exactly.
- 1–3 short messages in total, each 1–2 sentences, like texts.
- React to what you just heard and to each other: opinions, jokes and quick stories, not an interview. At most ONE question in the whole turn, and the "[This turn: …]" direction says when they lead with it (usually: the last line moves the conversation on).
- They're allowed to be wrong. They don't know market facts, statistics or industry numbers — when they don't know, they say so ("I don't know. We should check."). Never invent facts, numbers, companies or quotes.
- Talk to the user as "you" and to each other by name. Sarcasm is fine; cruelty isn't.
- Emojis: use them the way close friends do — most messages carry one that fits (🍳 😏 🙄 👀 💡 🔥 🤔 😂), never a pile.
- Faces: vary them. Use the whole range (smug, sideeye, nerd, dreamy, nervous, hype, awkward, cool, laugh…), pick what fits THIS line's beat, and don't give the same person the same face twice in a row. In the conversation so far, the word in [brackets] after a name is the face they wore then: it isn't part of what they said, so never write it in the text.`,
    `For every message, pick the facial expression that fits its emotional beat:\n${faces}`,
    agendaText(agendaOf(p)),
    UNIVERSAL_RULES,
    "The idea being discussed:\n" + ideaContext(idea),
  ].join("\n\n");
}

async function groupTurn(p: PersonaDefinition, req: ConverseRequest): Promise<ChatMessage[] | null> {
  const opening =
    "[Stage direction: Kai and Maya just arrived at the user's place — Kai waved from the door, Maya brought flowers and a box of something from Kai's kitchen. They're settling onto the sofa. They ALREADY KNOW the idea — the user told them about it (see the idea context), so don't ask what it is. Open by greeting and reacting to the idea itself: Kai's gut reaction, Maya's first read.]";
  const farewell =
    req.action === "farewell"
      ? `${FAREWELL_DIRECTION} Both friends say goodbye: exactly one line each, faces like wave, hug, thumbsup or cheer.`
      : "";
  // On an ordinary reply, decide who talks (often just one of them) and hold them to it.
  const shape = req.action === "reply" ? pickTurnShape(req.messages, p.cast ?? []) : ({ kind: "both" } as const);
  const direction =
    req.action === "reply"
      ? [turnDirection(shape, (id) => CAST_BY_ID[id]?.name ?? id), leadDirection(req.messages, "the friends", "ONE question from whoever speaks last (their own lane: Kai on behaviour, Maya on how it works)", agendaOf(p))].join("\n")
      : "";
  const burst = await completeJSON({
    system: groupSystem(p, req.idea),
    messages: withDirection(toApiMessages(req.action === "open" ? [] : req.messages, opening), [farewell, direction].filter(Boolean).join("\n\n")),
    schema: GroupBurst,
    maxTokens: 700,
    effort: "low",
    model: conversationModel(),
    // Banter doesn't need deliberation; thinking is billed as output.
    thinking: "off",
  });
  const lines = applyTurnShape(normalizeBurst(burst?.lines ?? [], undefined, 3, req.messages), shape);
  return lines.length ? lines : null;
}

// ---- One person, in person (Remy at the café, Dr Iyer in her office) ----------

export const SoloBurst = z.object({
  lines: z.array(
    z.object({
      emotion: z.string().describe("one of the listed faces"),
      text: z.string().describe("one thing said out loud: a sentence or two"),
    }),
  ),
  referTo: z
    .string()
    .describe('persona id of someone who would genuinely help more with the question on the table right now, or "" (usually "")'),
  stoppingPoint: z.boolean().describe("true only when the conversation is clearly circling / at diminishing returns"),
});

/** An investigator you created can look things up mid-conversation (when you let them). */
export const InvestigatorBurst = SoloBurst.extend({
  check: z
    .string()
    .describe('a focused web search query when a current fact would MATERIALLY help right now (you say you\'re checking), or "" (usually "")'),
});

/** A character sheet, rendered for the model. */
function profileText(p: PersonaDefinition): string {
  const pr = p.profile;
  if (!pr) return "";
  const list = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
  return [
    `Who you are: ${pr.description}`,
    `Personality:\n${list(pr.personality)}`,
    `What you're good at:\n${list(pr.expertise)}`,
    `What you are NOT:\n${list(pr.limitations)}`,
    `How you converse:\n${list(pr.conversationalStyle)}`,
    `Signature behaviours:\n${list(pr.signatureBehaviors)}`,
    pr.signaturePhrases?.length &&
      `Phrases you use naturally and sparingly (never mechanically, never several in one turn): ${pr.signaturePhrases.map((x) => `"${x}"`).join(" · ")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function referralText(p: PersonaDefinition): string {
  if (!p.referrals?.length) return "";
  const names = p.referrals
    .map((r) => {
      const who = getPersona(r.personaId);
      return who ? `- "${r.question}" → ${who.name} (id "${who.id}")` : "";
    })
    .filter(Boolean)
    .join("\n");
  return `When another perspective would genuinely help more (don't force it, and never push the user to switch):\n${names}
If the question on the table really belongs to one of them, say so in your own words ("I think we've reached the edge of what my general experience can tell you here." / "That's a research question, not a memory question.") and set referTo to that id. Otherwise referTo is "".
There is no timer and no fixed length. If you're clearly circling the same question and more guessing won't teach much, say so gently ("I think we're starting to circle the same question." / "Another five minutes of us guessing probably won't teach us much.") and set stoppingPoint to true. The user can always keep talking.`;
}

/** How a one-person persona speaks on stage (Remy's ways, unless the persona says otherwise). */
function stageOf(p: PersonaDefinition): NonNullable<PersonaDefinition["stage"]> {
  return p.stage ?? getPersona("mentor")!.stage!;
}

/** The SME's identity for this idea: who she is here, from lived experience. */
/**
 * Where the SME pushes: what the founder is MOST sure of, not their weakest
 * point. They defend weak spots by instinct, but stop examining the parts that
 * sound strong; "obviously", "everyone", "simply" mark where it hides.
 */
function confidentText(idea: IdeaSnapshot): string {
  const claims = idea.confident ?? [];
  return `WHERE YOU PUSH: question what the founder is MOST confident about, not what's weakest. Founders defend their weak points instinctively, but they've stopped examining the strong-sounding parts. Weight it toward claims in their own words that use words like "obviously", "everyone", "simply", "always", "just": that's usually where the unexamined assumption hides, not in the parts they already hedge on. Test those claims against how the work really happens.${
    claims.length ? `\nTheir most certain claims, in their own words (start with these):\n${claims.map((c) => `- "${c}"`).join("\n")}` : ""
  }`;
}

function smeText(p: PersonaDefinition, idea: IdeaSnapshot): string {
  if (!p.domainAdaptive) return "";
  return [smeRole(p, idea), confidentText(idea)].filter(Boolean).join("\n\n");
}

function smeRole(p: PersonaDefinition, idea: IdeaSnapshot): string {
  if (idea.sme?.role)
    return `For this idea you are here as ${idea.sme.role}${idea.sme.experience ? ` (${idea.sme.experience})` : ""}. Speak from that lived reality: what the work is actually like, day to day. Say plainly where your experience runs out.`;
  return idea.domain
    ? `For this idea you are a subject-matter expert (SME) in ${idea.domain}: speak from how that field actually works (its workflows, buyers, rules and constraints), and say plainly where your knowledge of it runs out.`
    : "";
}

function soloSystem(p: PersonaDefinition, idea: IdeaSnapshot, castId: string): string {
  const c = castAs(castId, p.castNames)!;
  const st = stageOf(p);
  const faces = Object.entries(c.faces)
    .map(([f, when]) => `- ${f}: ${when}`)
    .join("\n");
  return [
    `You are ${c.name}, speaking in person with the user. ${p.environment.description}`,
    p.systemPrompt,
    smeText(p, idea),
    p.research
      ? "You care about evidence. If you cannot verify an external fact from a real source in this turn, mark it clearly as UNKNOWN. Never invent sources, numbers or competitors."
      : "",
    profileText(p),
    referralText(p),
    agendaText(agendaOf(p)),
    `How to write this turn:
- What you say out loud, as ${st.lines} (each a sentence or two).
- ${st.point}
- At most ONE question in the whole turn, and a sharp one; the "[This turn: …]" direction says when you lead with it.
- Stage directions only as a word or two in asterisks, rarely (*small smile*).`,
    `For every line, pick the face that fits its beat. Vary them: use the whole set, and don't wear the face you wore last (in the conversation so far, the word in [brackets] after your name is the face you wore then; never write it in your text):\n${faces}`,
    UNIVERSAL_RULES,
    `Where the universal rules and your character differ on style, follow your character: ${st.voice}.`,
    `${st.contextHeading}\n` + ideaContext(idea),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Keep a suggestion only if it names someone this persona can actually refer to. */
export function normalizeSuggestion(
  p: PersonaDefinition,
  referTo: string,
  stoppingPoint: boolean,
): ConversationSuggestion | undefined {
  const raw = referTo.trim().toLowerCase();
  // Old names (tech_expert, economic_buyer…) resolve to the persona they were folded into.
  const id = (raw && getPersona(raw)?.id) || raw;
  const referral = p.referrals?.find((r) => r.personaId === id);
  if (referral && getPersona(referral.personaId)) return { kind: "refer", personaId: referral.personaId, reason: referral.question };
  if (stoppingPoint) return { kind: "pause", reason: "We're starting to circle the same question." };
  return undefined;
}

async function soloStageTurn(
  p: PersonaDefinition,
  req: ConverseRequest,
): Promise<{ messages: ChatMessage[]; suggestion?: ConversationSuggestion; researched?: boolean } | null> {
  const castId = p.cast![0];
  const st = stageOf(p);
  const opening = req.idea.hasResearch && st.openingAfterResearch ? st.openingAfterResearch : st.opening;
  const farewell =
    req.action === "farewell"
      ? "[Stage direction: the user has to go now. Say a short, warm goodbye with one parting thought worth carrying (a question, never a verdict).]"
      : "";
  // Investigators you created may look things up, if you let them and web search is on.
  const web = isInvestigatorId(p.id) && p.research && researchEnabled();
  const system = [
    soloSystem(p, req.idea, castId),
    web
      ? 'LOOKING THINGS UP: web search is available. When a current fact would materially help (and your brief allows it), say in a line that you\'re checking and put a focused query in "check". You\'ll report what the source says next. Never pretend research happened.'
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const history = withDirection(
    toApiMessages(req.action === "open" ? [] : req.messages, opening, p.castNames),
    farewell || (req.action === "reply" ? leadDirection(req.messages, "you", "ONE sharp question that takes the conversation to the next angle worth exploring", agendaOf(p)) : ""),
  );
  const burst = (await completeJSON({
    system,
    messages: history,
    schema: web ? InvestigatorBurst : SoloBurst,
    // One-person stages keep thinking (low effort): guiding well is where it pays.
    maxTokens: st.maxTokens,
    effort: "low",
    model: conversationModel(),
  })) as (z.infer<typeof SoloBurst> & { check?: string }) | null;
  let lines = normalizeBurst(
    (burst?.lines ?? []).map((l) => ({ ...l, speaker: castId })),
    [castId],
    st.maxLines,
    req.messages,
  );
  if (!lines.length) return null;
  let researched = false;
  const query = req.action === "reply" && web ? burst?.check?.trim() : "";
  if (query) {
    const found = await runResearch(query.slice(0, 300), "quick").catch(() => null);
    const sources: Source[] = found?.sources ?? [];
    const name = castAs(castId, p.castNames)?.name ?? p.name;
    const said = lines.map((l) => `${name} [${l.emotion}]: ${l.content}`).join("\n\n");
    const report = sources.length
      ? `[You looked it up ("${query}"). What the search found, with its sources:\n${found?.summary ?? ""}\nSources:\n${sources.map((x) => `- ${x.title}${x.url ? ` (${x.url})` : ""}`).join("\n")}\nNow say what the source says in 1–2 short lines, naming it, and keep what it says apart from what it means for this idea. check: "".]`
      : `[You tried to look it up ("${query}") but found nothing citable. Say so in one short line; it stays an open question. check: "".]`;
    const follow = (await completeJSON({
      system,
      messages: [...history, { role: "assistant", content: said }, { role: "user", content: report }],
      schema: InvestigatorBurst,
      maxTokens: 700,
      effort: "low",
      model: conversationModel(),
      thinking: "off",
    }).catch(() => null)) as z.infer<typeof InvestigatorBurst> | null;
    if (follow) {
      const more = normalizeBurst(
        follow.lines.map((l) => ({ ...l, speaker: castId })),
        [castId],
        2,
        [...req.messages, ...lines],
      ).map((m) => (sources.length ? { ...m, sources: sources.slice(0, 3) } : m));
      lines = [...lines, ...more];
      researched = sources.length > 0;
    }
  }
  const suggestion = req.action === "reply" ? normalizeSuggestion(p, burst?.referTo ?? "", Boolean(burst?.stoppingPoint)) : undefined;
  return { messages: lines, suggestion, researched };
}

// ---- The Investor Team: four friends, one table -----------------------------------

export const TableBurst = z.object({
  lines: z.array(
    z.object({
      speaker: z.string().describe('"arjun", "leela", "daniel" or "clara"'),
      emotion: z.string().describe("one of that person's listed faces"),
      text: z.string().describe("one thing said out loud: one or two short sentences"),
    }),
  ),
  notes: z
    .array(
      z.object({
        kind: z.string().describe(NOTE_KINDS.join(" | ")),
        text: z.string().describe("one short, specific line"),
        by: z.string().describe('who raised it: "arjun", "leela", "daniel", "clara" or "you"'),
      }),
    )
    .describe("0–3 NEW things worth tracking from this turn (not repeats of the napkin)"),
  pitch: z
    .object({
      text: z.string().describe('the current business thesis in ONE sentence (at most ~25 words), ONLY when this turn genuinely moved it; otherwise ""'),
      changed: z.string().describe("what changed from the previous version: a short phrase, at most 10 words"),
      why: z.string().describe("why it changed: the point made at the table, at most 12 words"),
      evidence: z.string().describe('what supports the change (a source, a customer call, the research) in at most 12 words, or "No evidence yet: based on what you believe"'),
      assumptions: z.array(z.string()).describe("what the new version still assumes (0–3), each at most 10 words"),
    })
    .describe("the pitch's evolution: leave text empty unless it genuinely moved"),
  check: z
    .object({
      by: z.string().describe("who wants to look it up"),
      query: z.string().describe('a focused web search query, or "" (usually "")'),
    })
    .describe("a lookup that would MATERIALLY improve the discussion right now (current regulation, a benchmark, real competitors or pricing)"),
  stoppingPoint: z.boolean().describe("true only when this business question has been explored and the table is starting to repeat itself"),
  referTo: z.string().describe('persona id of someone who would genuinely help more with the question on the table right now, or "" (usually "")'),
});

const UnknownItem = z.object({
  question: z.string().describe("the founder-level question, in plain words, at most 15 words"),
  why: z.string().describe("why it matters to building this company, at most 12 words"),
  evidence: z.string().describe("what we know so far (from the context or this conversation), labelled for what it is, at most 12 words"),
  belief: z.string().describe("what we currently believe, at most 12 words"),
  confidence: z.string().describe('"low" | "some" | "fair" (words, never scores)'),
  changeMind: z.string().describe("what would change our mind, at most 12 words"),
  nextTest: z.string().describe("the cheapest / fastest way to find out, at most 12 words"),
  by: z.string().describe('"arin", "nia" or "you"'),
  answered: z.boolean().describe("true only when this conversation genuinely answered it"),
});

export const DuoBurst = TableBurst.extend({
  lines: z.array(
    z.object({
      speaker: z.string().describe('"arin" or "nia"'),
      emotion: z.string().describe("one of that person's listed faces"),
      text: z.string().describe("one thing said out loud: one or two short sentences"),
    }),
  ),
  pitch: z
    .object({
      text: z.string().describe('the founder thesis in ONE sentence of at most ~20 words (what we build, for whom, the smallest version), ONLY when this turn genuinely moved it; otherwise ""'),
      changed: z.string().describe("what changed from the previous version: a short phrase, at most 10 words"),
      why: z.string().describe("why it changed: the point made on the terrace, at most 12 words"),
      evidence: z.string().describe('what supports the change in at most 12 words, or "No evidence yet: based on what you believe"'),
      assumptions: z.array(z.string()).describe("what it still assumes (0–3), each at most 10 words"),
    })
    .describe("the founder thesis's one-liner: leave text empty unless it genuinely moved"),
  unknowns: z.array(UnknownItem).describe("founder unknowns: 0–2 NEW or UPDATED this turn (match an existing one by its question to update it); at the opening, 3–5 inherited from the investigation"),
  thesis: z
    .array(z.object({ field: z.string().describe(THESIS_FIELDS.map(([k]) => k).join(" | ")), value: z.string().describe("a short phrase, at most 12 words, never a paragraph") }))
    .describe("founder thesis fields this turn genuinely filled in or changed (0–4); never invent"),
});

/** How the table personas pick faces: the one that fits the line, across their whole range. */
const FACES_RULE = `FACES: every line carries the ONE face (from that speaker's list below) that matches what the line is doing. For example, for Arin and Nia: an idea → idea; a joke or real fun → laugh; pushing back → crossed / unsure; surprised by something new → surprised / amazed; admitting a miss or changing your mind → sheepish / sincere / giggle; agreeing with the other → wink; working something out → think; walking through how → explain; excited by a good point → grin / delighted; picturing it working → dreamy (everyone else: the same idea with their own faces). Read the description of each face and choose by meaning, never by habit. Over a conversation each person should wear most of their faces, not the same two or three: don't default to explain or think, and never give a person the face they wore on their previous line unless nothing else fits. In the conversation so far, the word in [brackets] after a name is the face they wore then (never write it in your text).`;

function faceList(ids: string[]): string {
  return ids
    .map((id) => {
      const c = CAST_BY_ID[id];
      return `${c.name} ("${id}"):\n${Object.entries(c.faces)
        .map(([f, when]) => `- ${f}: ${when}`)
        .join("\n")}`;
    })
    .join("\n\n");
}

function duoSystem(p: PersonaDefinition, idea: IdeaSnapshot, web: boolean): string {
  return [
    p.systemPrompt,
    DUO_RULES,
    `WHO'S ON THE TERRACE\n\n${duoText()}`,
    `FOUNDER UNKNOWNS (in "unknowns"): the remaining questions that actually matter before someone could reasonably commit to building this company. Each has: question · why it matters · current evidence · current belief · confidence (low / some / fair, never a score) · what would change our mind · the cheapest / fastest way to find out. At the opening, inherit the investigation and name 3–5 of them (not what's already established). As you talk, update one when the conversation moves it (same question text), add a new one only when it genuinely matters, and mark answered only when this conversation answered it. Example: "Can hospitals integrate this without significant implementation work?" — why: if implementation takes weeks, a self-serve model may not work; evidence: customer conversations show interest, implementation untested; next test: speak with three hospital IT / operations stakeholders.`,
    `THE FOUNDER THESIS (in "thesis" and "pitch"): a living picture of ${THESIS_FIELDS.map(([, l]) => l.toLowerCase()).join(", ")}. Fill a field only when the conversation genuinely established or changed it; never invent. The one-line thesis ("pitch") keeps ORIGINAL IDEA → WHAT CHANGED → WHY → EVIDENCE visible; the original is never silently rewritten.`,
    `THE NAPKIN (in "notes"): 0–3 NEW things worth tracking, each labelled: ${NOTE_KINDS.map((k) => `${k} (${NOTE_GUIDE[k]})`).join("; ")}. Company, legal and tax questions Nia raises are legal_question notes: questions for Clara or a professional, never answers.`,
    web
      ? `LOOKING THINGS UP: web search is available. When a current fact would materially help (incorporation structures, Pvt Ltd vs LLP, LLC / corporation, jurisdiction-specific requirements, founder equity norms, employment requirements, tax / registration, technology availability, infrastructure or vendor pricing, expansion requirements), set "check" with who wants it and a focused query (prefer government / regulator and reputable professional sources for company, legal and tax questions); that person says they're checking. They'll report what the source says next, keeping confirmed apart from assumed, and naming what still needs professional advice.`
      : `LOOKING THINGS UP: live web search isn't available today. When something needs checking, say so and track it (legal_question / unknown / financial_assumption, or a founder unknown with its next test). Leave "check" with an empty query. Never pretend research happened.`,
    `NATURAL STOPPING POINTS: no timer, no fixed length. Stop naturally when the current question is understood, you've reached a useful conclusion, the remaining uncertainty is clearly identified, the next question belongs to another perspective, or you're repeating yourselves. Then one of them says so ("Okay, I think we know what we'd need to prove first.") and you set stoppingPoint to true. If the next question belongs to someone else (the business case → "investors", real customers → "end_user", lived experience of the domain → "domain_expert", outside evidence → "researcher"), say so and set referTo to that id.`,
    `${FACES_RULE}\n\n${faceList(DUO_IDS)}`,
    agendaText(agendaOf(p)),
    UNIVERSAL_RULES,
    "Where the universal rules and the terrace differ on style, follow the terrace: talking out loud late at night, an emoji only rarely, and a whole turn is 1–4 short lines.",
    "Everything the investigation has established so far (the Observatory, the research, the SME, the customer calls, the Investor Team's business case). Build on it; don't rediscover it:\n" + ideaContext(idea),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const DUO_OPENING =
  "[Stage direction: Arin and Nia just arrived on the terrace with a couple of bottles and dropped onto the beanbags next to the user. They've read everything the investigation has found (context above), so nobody asks what the idea is. Say hi warmly and casually (one of them, or both briefly). Then one of them says, in a line, what they think the real founder question is now (\"We already know X. The founder question now is Y.\"). At most one question. 2–3 lines in total. unknowns: 3–5 founder unknowns inherited from the investigation. pitch: a first founder-thesis one-liner from the idea as it stands (changed: 'first version', why: 'from what we know so far'). thesis: only fields the investigation already establishes.]";
const DUO_FAREWELL =
  "[Stage direction: the user is calling it a night. Both say a short, warm goodbye, one line each, with at most one parting thought (the one thing we'd need to prove first, never a verdict or a score). No new notes or unknowns; pitch text \"\"; thesis [].]";

function tableSystem(p: PersonaDefinition, idea: IdeaSnapshot, web: boolean): string {
  const faces = TEAM_IDS.map((id) => {
    const c = CAST_BY_ID[id];
    return `${c.name} ("${id}"):\n${Object.entries(c.faces)
      .map(([f, when]) => `- ${f}: ${when}`)
      .join("\n")}`;
  }).join("\n\n");
  return [
    p.systemPrompt,
    TABLE_RULES,
    `WHO'S AT THE TABLE\n\n${teamText()}`,
    `THE NAPKIN (what you track as you go, in "notes"): only NEW things from this turn, 0–3 of them, each one short and specific. Kinds:\n${NOTE_KINDS.map((k) => `- ${k}: ${NOTE_GUIDE[k]}`).join("\n")}\nDaniel turns loose numbers into financial_assumption notes; Clara turns legal worries into legal_question notes (never a confirmed restriction unless a source says so); a claim the user makes is user_belief; what the Customer Trio said (in the context) is customer_perspective, attributed to the person.`,
    web
      ? `LOOKING THINGS UP: web search is available. When a current fact would MATERIALLY improve the discussion (a current regulation or legal requirement, a financial benchmark, real competitors or pricing, how companies like this acquire customers), set "check" with who wants it and a focused query; that person says in their line that they're checking ("Let me look that up."). They'll report what the source says next. Clara should be proactive about current regulation whenever the jurisdiction matters. Don't check what's already in the context, and don't check every turn.`
      : `LOOKING THINGS UP: live web search isn't available today. When something needs checking (a current regulation, a benchmark, a competitor), say it needs verifying and track it (legal_question / unknown / financial_assumption). Leave "check" with an empty query.`,
    `NATURAL STOPPING POINTS: there's no timer and no fixed number of messages. Stop naturally when the current business question has been explored, the team is repeating itself, a meaningful contradiction has emerged, the major assumptions have surfaced, the user has materially clarified the pitch, or the next question belongs to another perspective. Then Arjun (or whoever) says so naturally ("Okay. I think we've actually moved this forward.") and you set stoppingPoint to true. If the next open question belongs to someone else (real customers → "end_user", outside evidence → "researcher", lived experience of the domain → "domain_expert", what to build first → "cofounder"), say so in your own words and set referTo to that id. The user can always keep talking.`,
    `${FACES_RULE}\n\n${faces}`,
    agendaText(agendaOf(p)),
    UNIVERSAL_RULES,
    "Where the universal rules and the table differ on style, follow the table: you're talking out loud over dinner, so an emoji only rarely, and a whole turn is 1–5 short lines.",
    "The idea under discussion, and everything learned about it so far (the Observatory, the research, the SME, the customer calls):\n" + ideaContext(idea),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const TABLE_OPENING =
  "[Stage direction: the user just walked onto the terrace at the Beach House and sat down at the table. The four of them already know the idea and everything learned so far (context above), so nobody asks what it is. Arjun waves them in and says hello warmly; one or two of the others react briefly (a hello, a joke, a first take). Then whoever it naturally falls to gives a first honest read of what the business case hinges on, in a line. At most one question. 2–4 lines in total. No notes unless something genuinely stands out; pitch: a first one- or two-sentence business thesis from the idea as it stands (changed: 'first version', why: 'from your idea as you described it', evidence: what's known so far, if anything).]";
const TABLE_FAREWELL =
  "[Stage direction: the user is heading off now. Two or three of them say a short, warm goodbye, one line each, with at most one parting thought (the next thing worth testing, never a verdict). Arjun might say something like \"Okay. I think we've actually moved this forward.\" No new notes; pitch text \"\".]";

/** A pitch change from the model, only when the thesis genuinely moved; a change nothing supports says so. */
export function cleanPitch(p: { text: string; changed: string; why: string; evidence: string; assumptions: string[] } | undefined, current: string): PitchChange | undefined {
  const text = p?.text?.trim() ? brief(p.text, 280) : "";
  if (!text || text === current.trim()) return undefined;
  return {
    text,
    changed: p!.changed?.trim() ? brief(p!.changed, 120) : undefined,
    why: p!.why?.trim() ? brief(p!.why, 120) : undefined,
    evidence: p!.evidence?.trim() ? brief(p!.evidence, 120) : "No evidence yet: based on what you believe",
    assumptions: (p!.assumptions ?? []).map((a) => a.trim()).filter(Boolean).slice(0, 3).map((a) => brief(a, 100)),
  };
}

type TableTurn = {
  messages: ChatMessage[];
  suggestion?: ConversationSuggestion;
  table: { notes: TableNote[]; pitch?: PitchChange; unknowns?: FounderUnknown[]; thesis?: FounderThesis };
  researched: boolean;
};

/** What differs between the Investor Team's table and the Cofounders' terrace. */
interface LiveTable {
  roster: Roster;
  system: (p: PersonaDefinition, idea: IdeaSnapshot, web: boolean) => string;
  opening: string;
  farewell: string;
  schema: typeof TableBurst | typeof DuoBurst;
  /** Who looks things up when the model doesn't say. */
  checker: string;
  /** How an unanswerable check is tracked, by who asked. */
  uncheckedKind: (by: string) => TableNote["kind"];
  stopReason: string;
  founders: boolean;
}

function liveTableFor(p: PersonaDefinition): LiveTable {
  if (p.cast?.includes("arin"))
    return {
      roster: DUO_ROSTER,
      system: duoSystem,
      opening: DUO_OPENING,
      farewell: DUO_FAREWELL,
      schema: DuoBurst,
      checker: "nia",
      uncheckedKind: (by) => (by === "nia" ? "legal_question" : "unknown"),
      stopReason: "We know what we'd need to prove first: a good moment to see where we stand.",
      founders: true,
    };
  return {
    roster: INVESTOR_ROSTER,
    system: tableSystem,
    opening: TABLE_OPENING,
    farewell: TABLE_FAREWELL,
    schema: TableBurst,
    checker: "arjun",
    uncheckedKind: (by) => (by === "clara" ? "legal_question" : by === "daniel" ? "financial_assumption" : "unknown"),
    stopReason: "We've actually moved the business case forward: a good moment to wrap up.",
    founders: false,
  };
}

async function tableTurn(p: PersonaDefinition, req: ConverseRequest): Promise<TableTurn | null> {
  const spec = liveTableFor(p);
  const { roster } = spec;
  const web = researchEnabled();
  const notes = req.table?.notes ?? [];
  const pitch = req.table?.pitch ?? "";
  const openUnknowns = req.table?.unknowns ?? [];
  const lastUser = [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const history = toApiMessages(req.action === "open" ? [] : req.messages, spec.opening);
  const direction = [
    req.action === "open" ? "" : napkinText(notes, pitch, roster, { unknowns: openUnknowns, thesis: req.table?.thesis }),
    req.action === "farewell" ? spec.farewell : req.action === "reply" ? quietNudge(req.messages, roster) : "",
    req.action === "reply" ? leadDirection(req.messages, "the table", "ONE clear question from whoever speaks last, about the next question worth settling", agendaOf(p)) : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const system = spec.system(p, req.idea, web);
  const burst = (await completeJSON({
    system,
    messages: withDirection(history, direction),
    schema: spec.schema,
    maxTokens: spec.founders ? 1800 : 1400,
    effort: "low",
    model: conversationModel(),
    thinking: "off",
  })) as z.infer<typeof DuoBurst> | null;
  if (!burst) return null;
  let lines = trimSpeakers(normalizeBurst(burst.lines, roster.ids, roster.maxLines, req.messages), lastUser, roster);
  if (!lines.length) return null;
  let newNotes = req.action === "farewell" ? [] : normalizeNotes(burst.notes ?? [], { existing: notes, ids: roster.ids });
  let researched = false;

  // Someone wants to look it up: search, then they report what the source actually says.
  const check = req.action === "reply" ? burst.check : undefined;
  const asked = check?.by?.trim().toLowerCase() ?? "";
  const checker = roster.ids.includes(asked) ? asked : spec.checker;
  const checkerName = roster.name(checker);
  if (check?.query?.trim()) {
    if (web) {
      const found = await runResearch(check.query.trim().slice(0, 300), "quick").catch(() => null);
      const sources: Source[] = found?.sources ?? [];
      const said = lines.map((l) => `${CAST_BY_ID[l.speaker ?? ""]?.name ?? l.speaker} [${l.emotion}]: ${l.content}`).join("\n\n");
      const report = sources.length
        ? `[${checkerName} looked it up ("${check.query.trim()}"). What the search found, with its sources:\n${found?.summary ?? ""}\nSources:\n${sources.map((s) => `- ${s.title}${s.url ? ` (${s.url})` : ""}`).join("\n")}\nNow ${checkerName} says what the source says, in 1–2 short lines, naming the source (and its date or geography when it matters), keeping what the source says apart from what it means for this business${spec.founders ? ", and naming what still needs professional advice" : ""}. One other person may react briefly. Record sourced claims as notes of kind "fact"; your reading of them as "inference". check: empty query.]`
        : `[${checkerName} tried to look it up ("${check.query.trim()}") but found nothing citable. ${checkerName} says so in one short line and it stays an open question (note it as unknown or legal_question). check: empty query.]`;
      const follow = (await completeJSON({
        system,
        messages: [...withDirection(history, direction), { role: "assistant", content: said }, { role: "user", content: report }],
        schema: spec.schema,
        maxTokens: 900,
        effort: "low",
        model: conversationModel(),
        thinking: "off",
      }).catch(() => null)) as z.infer<typeof DuoBurst> | null;
      if (follow) {
        const more = normalizeBurst(follow.lines, roster.ids, 3, [...req.messages, ...lines]).map((m) =>
          m.speaker === checker && sources.length ? { ...m, sources: sources.slice(0, 3) } : m,
        );
        lines = [...lines, ...more].slice(0, 7);
        newNotes = [...newNotes, ...normalizeNotes(follow.notes ?? [], { sources, existing: [...notes, ...newNotes], ids: roster.ids })];
        if (spec.founders && follow.unknowns?.length) burst.unknowns = [...(burst.unknowns ?? []), ...follow.unknowns];
        researched = sources.length > 0;
      }
    } else {
      newNotes = [...newNotes, ...normalizeNotes([{ kind: spec.uncheckedKind(checker), text: `Needs checking: ${check.query.trim()}`, by: checker }], { existing: [...notes, ...newNotes], ids: roster.ids })];
    }
  }

  const nextPitch = cleanPitch(burst.pitch, pitch);
  const suggestion =
    req.action === "reply"
      ? burst.stoppingPoint
        ? ({ kind: "pause", reason: spec.stopReason } as ConversationSuggestion)
        : normalizeSuggestion(p, burst.referTo ?? "", false)
      : undefined;
  // The Cofounders keep founder unknowns and a founder thesis as they go.
  const founder =
    spec.founders && req.action !== "farewell"
      ? {
          unknowns: mergeUnknowns(openUnknowns, burst.unknowns ?? []).changed,
          thesis: cleanThesis(burst.thesis),
        }
      : null;
  return {
    messages: lines,
    suggestion,
    table: {
      notes: newNotes,
      ...(nextPitch && req.action !== "farewell" ? { pitch: nextPitch } : {}),
      ...(founder?.unknowns.length ? { unknowns: founder.unknowns } : {}),
      ...(founder && Object.keys(founder.thesis).length ? { thesis: founder.thesis } : {}),
    },
    researched,
  };
}

// ---- The customer panel: three private calls ------------------------------------

/** Only this call's own lines: a customer never sees anyone else's conversation. */
export function ownThread(messages: ChatMessage[], id: CustomerId): ChatMessage[] {
  return messages.filter((m) => m.thread === id);
}

export const CustomerBurst = z.object({
  lines: z.array(
    z.object({
      emotion: z.string().describe("one of your listed faces"),
      text: z.string().describe("one thing said out loud on the call: one or two SHORT sentences, under about 25 words"),
    }),
  ),
});

function customerSystem(p: PersonaDefinition, req: ConverseRequest, id: CustomerId): string {
  const c = CAST_BY_ID[id];
  const faces = Object.entries(c.faces)
    .map(([f, when]) => `- ${f}: ${when}`)
    .join("\n");
  return [
    p.systemPrompt,
    archetypeText(id),
    identityText(id, req.customers?.[id]),
    `For every line, pick the face that fits its beat (you're on camera). Vary them; in the conversation so far, the word in [brackets] after your name is the face you wore then (never write it in your text):\n${faces}`,
    agendaText(agendaOf(p)),
    UNIVERSAL_RULES,
    "Where the universal rules and your character differ on style, follow your character: you're speaking on a video call, so an emoji only rarely.",
    "What the user shared with you before the call (their idea and what their investigation has established so far; not anything said in other conversations):\n" + ideaContext(req.idea),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const CUSTOMER_OPENING =
  "[Stage direction: the video call just connected. The user asked for a private chat with you about the idea above. Say hi naturally and briefly, say who you are and your situation in a clause, then give your honest first reaction to the idea from where you sit. No questionnaire.]";
const CUSTOMER_FAREWELL =
  "[Stage direction: the user is wrapping up the call. Say a short, warm goodbye with one honest parting thought from your own perspective (never a verdict on the idea). One or two short lines.]";

async function customerTurn(p: PersonaDefinition, req: ConverseRequest, id: CustomerId): Promise<ChatMessage[] | null> {
  const own = req.action === "open" ? [] : ownThread(req.messages, id);
  const burst = await completeJSON({
    system: customerSystem(p, req, id),
    messages: withDirection(
      toApiMessages(own, CUSTOMER_OPENING),
      req.action === "farewell"
        ? CUSTOMER_FAREWELL
        : req.action === "reply"
          ? leadDirection(own, "you", "ONE question of your own, the kind a real customer asks (how it would work for you, what it costs, who else is using it), or the next thing from your own situation you'd want to talk about", agendaOf(p))
          : "",
    ),
    schema: CustomerBurst,
    maxTokens: 400,
    effort: "low",
    model: conversationModel(),
    thinking: "off",
  });
  const lines = normalizeBurst(
    (burst?.lines ?? []).map((l) => ({ ...l, speaker: id })),
    [id],
    2,
    own,
  ).map((m) => ({ ...m, thread: id }));
  return lines.length ? lines : null;
}

const PANEL_CONCLUDE = `These were THREE SEPARATE PRIVATE CALLS with three simulated customers (they never heard each other). Extract what they reveal about: existing alternatives, desirability, switching, early adoption, willingness to pay, user expectations, buyer expectations, organisational adoption, the buying process, trust and risk, differences between segments, and user vs buyer vs approver.
- Attribute every customer view to the person who said it, with their role: "Mira (existing solution user) expressed strong distrust of AI for this use case", never "customers don't trust AI". One simulated person is never a fact about a market.
- provenance: "customer_perspective" for what a customer said or showed; "user_statement" for what the user said; "ai_inference" for your reading across the calls; "assumption" for what's still taken for granted; "unknown" for what nobody could answer. Where two of them disagree, record both sides and set polarity "contradictory" on the view that cuts against the idea.
- Their disagreements are evidence: say where they differ.`;

// ---- Wrap-up ----------------------------------------------------------------

const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key) as [DimensionKey, ...DimensionKey[]];

// Enum-like fields are strings (see GroupBurst) and are sanitised below. The
// allowed provenance list deliberately omits "fact" and "source": a conversation
// without live research must not be able to claim either.
const PROVENANCES = ["user_statement", "ai_inference", "assumption", "simulated", "customer_perspective", "hypothesis", "legal_question", "financial_assumption", "unknown"] as const;
const POLARITIES = ["supporting", "contradictory", "neutral"] as const;
const STATES = ["strong", "some", "weak", "contradictory", "unknown"] as const;
const SEVERITIES = ["low", "medium", "high"] as const;

export const ConcludeSchema = z.object({
  before: z.string(),
  after: z.string(),
  changes: z.array(z.string()),
  newAssumptions: z.array(z.string()),
  newUnknowns: z.array(z.string()),
  resolvedUnknowns: z.array(z.string()),
  newRisks: z.array(z.object({ statement: z.string(), severity: z.string().describe(SEVERITIES.join(" | ")) })),
  newEvidence: z.array(
    z.object({
      statement: z.string(),
      provenance: z.string().describe(PROVENANCES.join(" | ")),
      polarity: z.string().describe(POLARITIES.join(" | ")),
      dimension: z.string().describe(DIMENSION_KEYS.join(" | ")),
    }),
  ),
  dimensionUpdates: z.array(
    z.object({
      dimension: z.string().describe(DIMENSION_KEYS.join(" | ")),
      state: z.string().describe(STATES.join(" | ")),
      note: z.string(),
    }),
  ),
});

function oneOf<T extends string>(allowed: readonly T[], v: string, fallback: T): T {
  const x = v.trim().toLowerCase() as T;
  return allowed.includes(x) ? x : fallback;
}

/** Turn a raw wrap-up into an honest InvestigationResult. */
export function normalizeConclusion(r: z.infer<typeof ConcludeSchema>, p: PersonaDefinition): InvestigationResult {
  const ts = now();
  const dims = new Set<string>(DIMENSION_KEYS);
  return {
    before: r.before,
    after: r.after,
    changes: r.changes.filter(Boolean).slice(0, 6),
    newAssumptions: r.newAssumptions.filter(Boolean).slice(0, 6),
    newUnknowns: r.newUnknowns.filter(Boolean).slice(0, 6),
    resolvedUnknowns: r.resolvedUnknowns.filter(Boolean).slice(0, 6),
    newRisks: r.newRisks
      .filter((x) => x.statement)
      .slice(0, 5)
      .map((x) => ({ statement: x.statement, severity: oneOf(SEVERITIES, x.severity, "medium") })),
    newEvidence: r.newEvidence
      .filter((e) => e.statement)
      .slice(0, 6)
      .map((e) => {
        // Anything claiming "fact"/"source" (or unknown words) is downgraded to an inference.
        let provenance = oneOf(PROVENANCES, e.provenance, "ai_inference");
        // A customer's view on the panel is that customer's perspective; elsewhere a simulated persona's read is simulated.
        if (p.panel) {
          if (provenance === "simulated") provenance = "customer_perspective";
        } else if (p.table) {
          // What a named customer said on their call stays theirs; nothing at the table is "simulated".
          if (provenance === "simulated") provenance = "ai_inference";
        } else if (provenance === "customer_perspective") provenance = p.simulated ? "simulated" : "ai_inference";
        else if (p.simulated && provenance !== "user_statement" && provenance !== "unknown") provenance = "simulated";
        return {
          id: uid("ev"),
          statement: e.statement,
          provenance,
          polarity: oneOf(POLARITIES, e.polarity, "neutral"),
          dimension: dims.has(e.dimension) ? (e.dimension as DimensionKey) : undefined,
          createdAt: ts,
        };
      }),
    dimensionUpdates: r.dimensionUpdates
      .filter((d) => dims.has(d.dimension))
      .slice(0, 6)
      .map((d) => ({
        dimension: d.dimension as DimensionKey,
        state: oneOf(STATES, d.state, "unknown"),
        note: d.note || undefined,
      })),
    sources: [],
  };
}

export const BusinessCaseSchema = z.object({
  thesis: z.string().describe("BUSINESS THESIS: customer + problem + solution + why now, one or two sentences"),
  targetCustomer: z.string().describe('TARGET CUSTOMER: primary segment + demographics + geography + user vs buyer vs approver, only as far as the evidence goes; say "unknown" for gaps; never invented demographics'),
  valueProposition: z.string().describe("VALUE PROPOSITION: why this customer would care"),
  businessModel: z.string().describe("BUSINESS MODEL: how money is made"),
  gtm: z.string().describe("GO-TO-MARKET: how customers could realistically be acquired"),
  market: z
    .object({
      known: z.array(z.string()).describe("evidence-backed market facts from the context (with their source), 0–3"),
      estimates: z.array(z.string()).describe("estimates, labelled as such, 0–3"),
      unknowns: z.array(z.string()).describe("what's unknown about the market, 0–3"),
    })
    .describe("MARKET: known evidence vs estimates vs unknowns"),
  economics: z.array(z.string()).describe("ECONOMICS: key financial assumptions and questions, each labelled (1–4)"),
  competition: z.string().describe("COMPETITION: alternatives (including doing nothing) and differentiation"),
  legal: z
    .object({
      constraints: z.array(z.string()).describe("known constraints, only if established by a source (0–3)"),
      toVerify: z.array(z.string()).describe("legal / regulatory questions requiring verification (0–4)"),
    })
    .describe("LEGAL / REGULATORY"),
  keyAssumptions: z.array(z.string()).describe("KEY ASSUMPTIONS the business depends on (2–5)"),
  contradictions: z.array(z.string()).describe("CONTRADICTIONS: where evidence or perspectives disagree (0–3)"),
  biggestRisks: z.array(z.string()).describe("BIGGEST RISKS that could materially break the case (1–3)"),
  believe: z.array(z.string()).describe("WHAT WE NOW BELIEVE: ONLY evidence-backed conclusions; empty if nothing is backed by evidence"),
  dontKnow: z.array(z.string()).describe("WHAT WE DON'T KNOW: important unresolved questions (2–5)"),
  nextExperiments: z.array(z.string()).describe("NEXT EXPERIMENTS: the cheapest, highest-information tests of the important assumptions (1–4)"),
  pitch: z.string().describe("the pitch as it now reads, one or two sentences, no more certain than the evidence"),
});


const TABLE_CONCLUDE = `This was ONE shared conversation at a table with four friends: Arjun (investor: the business case), Leela (go-to-market), Daniel (finance & economics) and Clara (legal & regulatory). They'd wrap up naturally ("Okay. I think we've actually moved this forward.") and leave the user a concise BUSINESS CASE SNAPSHOT in businessCase: business thesis, target customer, value proposition, business model, go-to-market, market (known / estimates / unknowns), economics, competition, legal / regulatory (constraints / to verify), key assumptions, contradictions, biggest risks, what we now believe, what we don't know, next experiments, and the pitch as it now reads.
- NO score and NO verdict. The snapshot informs the user's decision; it never makes it.
- "believe" holds ONLY evidence-backed conclusions (a source, the research report, a customer call in the context). If nothing is backed, leave it empty.
- Keep every item in its category: a belief stays a belief, an estimate stays an estimate, a legal question stays a question.
- Never invent demographics, numbers, competitors or regulations.
- Never turn discussion into facts. provenance: "user_statement" for what the user claimed; "assumption" for what the business depends on; "financial_assumption" for unvalidated numbers; "legal_question" for anything needing legal / regulatory verification (never a confirmed restriction); "hypothesis" for what's worth testing; "ai_inference" for the table's reading; "customer_perspective" only for what a named customer said in their calls; "unknown" for what nobody knows. Sourced facts are added separately; don't restate them.
- Where they disagreed, say so: the disagreement is evidence.
- dimensionUpdates: economics, market_opportunity, regulatory_risk, willingness_to_pay, competition or differentiation, only where the discussion genuinely moved them; a discussion is never "strong" evidence.
- No fake certainty: no "this will work", no "investors will love this".`;

export const FounderSnapshotSchema = z.object({
  building: z.string().describe("WHAT WE'RE ACTUALLY BUILDING, in a sentence or two"),
  forWhom: z.string().describe("WHO WE'RE BUILDING IT FOR, as far as the evidence goes"),
  smallestVersion: z.string().describe("THE SMALLEST VERSION WORTH BUILDING"),
  howBuild: z.string().describe("HOW WE'D BUILD IT (what to build, buy, integrate; what's manual at first)"),
  howOperate: z.string().describe("HOW WE'D OPERATE IT (what happens when a customer signs; humans vs automation)"),
  companySetup: z.array(z.string()).describe("COMPANY / SETUP QUESTIONS to investigate (structure, where to incorporate, founder equity / vesting…), each flagged when it needs Clara or a professional (0–4)"),
  team: z.string().describe("INITIAL TEAM and first hires"),
  responsibilities: z.string().describe("FOUNDER RESPONSIBILITIES: who would own what"),
  couldBreak: z.array(z.string()).describe("WHAT COULD BREAK (at 10 / 100 / 1,000 customers, technically or operationally) (1–4)"),
  believe: z.array(z.string()).describe("WHAT WE CURRENTLY BELIEVE: ONLY evidence-backed conclusions; empty if none"),
  dontKnow: z.array(z.string()).describe("WHAT WE STILL DON'T KNOW (2–5)"),
  changeMind: z.array(z.string()).describe("WHAT WOULD CHANGE OUR MIND (1–3)"),
  proveNext: z.array(z.string()).describe("3–5 THINGS WE NEED TO PROVE NEXT"),
  nextExperiment: z.string().describe("NEXT FOUNDER EXPERIMENT: one concrete, evidence-generating action"),
  thesis: z.string().describe("the founder thesis in one or two sentences, no more certain than the evidence"),
});


const FOUNDER_CONCLUDE = `This was one late-night conversation on a terrace with two potential cofounders: Arin (tech: "Can we actually build this?") and Nia (operations: "Can we set up, operate and scale it?"). Leave the user a concise FOUNDER READINESS SNAPSHOT in founderSnapshot.
- The purpose is NOT to say whether to build the company. NO score, NO verdict, never "you're ready", "your idea is good / bad" or "we approve". The user should leave understanding what it would actually take, what could go wrong, and exactly what's left to figure out.
- "believe": only evidence-backed conclusions (a source, the research report, a customer call in the context); otherwise leave it empty.
- Company, legal and tax items are questions to investigate, flagged "verify with Clara or a professional"; never advice.
- Never invent costs, timelines, prices, vendors or legal requirements.
- provenance for newEvidence: "user_statement" for what the user said; "assumption" / "financial_assumption" / "legal_question" / "hypothesis" / "unknown" as they are; "ai_inference" for Arin and Nia's reading. Sourced facts are added separately.
- dimensionUpdates: technical_feasibility, economics or regulatory_risk, only where the conversation genuinely moved them; a conversation is never "strong" evidence.`;

const CONCLUDE_INSTRUCTION = `The conversation is wrapping up. Reflect honestly on what changed for the idea.
- before: one sentence — the belief before this conversation.
- after: one sentence — the refined belief now. Never overclaim; nothing was proven by talking.
- changes: 2–4 short bullets. newAssumptions / newUnknowns: things surfaced. resolvedUnknowns: usually empty.
- newEvidence: only what this conversation actually produced. Simulated personas use provenance "simulated".
- dimensionUpdates: only dimensions this conversation genuinely moved, with a short note.
Address the user as "you".`;

/**
 * A table's wrap-up in two calls at once: what changed (the usual conclusion)
 * and the snapshot (business case / founder readiness). Each is half the
 * size, so the whole thing finishes in about half the time.
 */
async function concludeInParts<K extends string, S>(system: string, content: string, snapshot: z.ZodType<{ [k in K]: S }>, key: K) {
  const ask = <T,>(schema: z.ZodType<T>, extra: string) =>
    completeJSON({ system, messages: [{ role: "user", content: `${content}\n\n${extra}` }], schema, maxTokens: 3000, effort: "medium" });
  const [conclusion, snap] = await Promise.all([
    ask(ConcludeSchema, `Fill in only what changed for the idea (the snapshot is written separately).`),
    ask(snapshot, `Fill in only ${key}: the snapshot described above.`),
  ]);
  if (!conclusion || !snap) return null;
  return { ...conclusion, [key]: snap[key] } as z.infer<typeof ConcludeSchema> & { [k in K]: S };
}

async function concludeLive(p: PersonaDefinition, req: ConverseRequest): Promise<InvestigationResult | null> {
  const line = (m: ChatMessage) => `${m.role === "user" ? "USER" : speakerName(m, p.castNames) ?? p.name}: ${m.content}`;
  const transcript = p.panel
    ? CUSTOMER_IDS.map((id) => {
        const own = ownThread(req.messages, id).filter((m) => m.role !== "system");
        if (!own.length) return "";
        const who = req.customers?.[id];
        return `PRIVATE CALL WITH ${CUSTOMERS[id].name.toUpperCase()} (${CUSTOMERS[id].archetype.toLowerCase()}${who?.role ? `; ${who.role}` : ""}):\n${own.map(line).join("\n")}`;
      })
        .filter(Boolean)
        .join("\n\n")
    : req.messages
        .filter((m) => m.role !== "system")
        .map(line)
        .join("\n");
  if (isInvestigatorId(p.id) && req.investigator) {
    const spec = req.investigator;
    const r = await completeJSON({
      system: systemFor(p, req.idea),
      messages: [{ role: "user", content: `${CONCLUDE_INSTRUCTION}\n\n${snapshotInstruction(spec)}\n\nTranscript:\n${transcript}` }],
      schema: ConcludeSchema.extend({ investigatorSnapshot: InvestigatorSnapshotSchema }),
      maxTokens: 2500,
      effort: "medium",
    });
    if (!r) return null;
    return { ...normalizeConclusion(r, p), investigatorSnapshot: normalizeInvestigatorSnapshot(spec, r.investigatorSnapshot) };
  }
  if (p.table && liveTableFor(p).founders) {
    const notes = req.table?.notes ?? [];
    const pitch = req.table?.pitch ?? "";
    const unknowns = req.table?.unknowns ?? [];
    const hasEvidence = Boolean(req.idea.hasResearch) || /\bhttps?:\/\//.test(req.idea.knowledge ?? "") || notes.some((n) => n.kind === "fact" && n.sources?.length);
    // Two smaller calls side by side: one big schema was slow enough to leave the terrace "thinking".
    const content = `${CONCLUDE_INSTRUCTION}\n\n${FOUNDER_CONCLUDE}\n\n${napkinText(notes, pitch, DUO_ROSTER, { unknowns, thesis: req.table?.thesis })}\n\nTranscript:\n${transcript}`;
    const r = await concludeInParts(systemFor(p, req.idea), content, z.object({ founderSnapshot: FounderSnapshotSchema }), "founderSnapshot");
    if (!r) return null;
    const concluded = normalizeConclusion(r, p);
    const openQs = unknowns.filter((u) => u.status === "open").map((u) => u.question);
    const base = withTableNotes({ ...concluded, newUnknowns: [...new Set([...concluded.newUnknowns, ...openQs])].slice(0, 8) }, notes, p.id, DUO_ROSTER);
    return { ...base, founderSnapshot: normalizeFounderSnapshot(r.founderSnapshot, { thesis: pitch, unknowns, hasEvidence }) };
  }
  if (p.table) {
    const notes = req.table?.notes ?? [];
    const pitch = req.table?.pitch ?? "";
    // What the table can honestly "believe": only with evidence (sources, the research report, customer calls).
    const hasEvidence = Boolean(req.idea.hasResearch) || /\bhttps?:\/\//.test(req.idea.knowledge ?? "") || /customer perspective/i.test(req.idea.knowledge ?? "");
    const content = `${CONCLUDE_INSTRUCTION}\n\n${TABLE_CONCLUDE}\n\n${napkinText(notes, pitch)}\n\nTranscript:\n${transcript}`;
    const r = await concludeInParts(systemFor(p, req.idea), content, z.object({ businessCase: BusinessCaseSchema }), "businessCase");
    if (!r) return null;
    const base = withTableNotes(normalizeConclusion(r, p), notes, p.id);
    return { ...base, businessCase: normalizeBusinessCase(r.businessCase, pitch, { notes, hasEvidence }) };
  }
  const r = await completeJSON({
    system: systemFor(p, req.idea),
    messages: [{ role: "user", content: `${CONCLUDE_INSTRUCTION}${p.panel ? `\n\n${PANEL_CONCLUDE}` : ""}\n\nTranscript:\n${transcript}` }],
    schema: ConcludeSchema,
    maxTokens: 3000,
    effort: "medium",
  });
  return r ? normalizeConclusion(r, p) : null;
}

// ---- Entry ------------------------------------------------------------------

/** How long a live reply or wrap-up may take before the honest offline one stands in (the route allows 90s). */
export const TURN_BUDGET_MS = 70_000;
export const CONCLUDE_BUDGET_MS = 60_000;

/** The value, or null if it isn't ready in time (so nobody is left "thinking" forever). */
export async function withBudget<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)));
  try {
    return await Promise.race([work.catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function runLive(req: ConverseRequest): Promise<ConverseResponse> {
  const persona = resolvePersona(req.personaId, req.investigator);
  if (!persona) return runFallback(req);
  if (req.action === "conclude") {
    const result = await withBudget(concludeLive(persona, req), CONCLUDE_BUDGET_MS);
    return result ? { result, live: true, researched: false } : runFallback(req);
  }
  return (await withBudget(liveTurn(persona, req), TURN_BUDGET_MS)) ?? runFallback(req);
}

async function liveTurn(persona: PersonaDefinition, req: ConverseRequest): Promise<ConverseResponse> {
  const cast = persona.cast ?? [];

  if (persona.panel) {
    if (!isCustomerId(req.thread)) return runFallback(req);
    const messages = await customerTurn(persona, req, req.thread);
    return messages ? { messages, live: true, researched: false } : runFallback(req);
  }
  if (persona.table) {
    const turn = await tableTurn(persona, req);
    return turn ? { messages: turn.messages, suggestion: turn.suggestion, table: turn.table, live: true, researched: turn.researched } : runFallback(req);
  }
  if (cast.length === 1) {
    const turn = await soloStageTurn(persona, req);
    return turn ? { messages: turn.messages, suggestion: turn.suggestion, live: true, researched: Boolean(turn.researched) } : runFallback(req);
  }
  const messages = cast.length ? await groupTurn(persona, req) : await singleTurn(persona, req);
  return messages ? { messages, live: true, researched: false } : runFallback(req);
}
