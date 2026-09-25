import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { getPersona, UNIVERSAL_RULES, type PersonaDefinition } from "../personas";
import { applyTurnShape, pickTurnShape, turnDirection } from "./turnShape";
import { BUDDY_CAST, CAST_BY_ID, EXPRESSIONS, EXPRESSION_NAMES, hasFace, inferFace, varyFace } from "../buddies";
import { completeJSON, completeText, conversationModel } from "../ai/claude";
import { uid, now } from "../id";
import { DIMENSIONS, type ChatMessage, type DimensionKey, type InvestigationResult } from "../types";
import type { ConversationSuggestion, ConverseRequest, ConverseResponse, IdeaSnapshot } from "./contract";
import { runFallback } from "./fallback";
import { archetypeText, CUSTOMERS, CUSTOMER_IDS, CUSTOMER_RULES, identityText, isCustomerId, type CustomerId } from "../customers";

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
    UNIVERSAL_RULES,
    "\nThe idea under discussion:\n" + ideaContext(idea),
    "\nWrite like you're texting in a chat: short paragraphs, and put a blank line between separate thoughts so each lands as its own message.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function speakerName(m: ChatMessage): string | null {
  return m.speaker ? CAST_BY_ID[m.speaker]?.name ?? null : null;
}

/** Chat history → API turns (merging consecutive same-role lines, labelling speakers). */
function toApiMessages(messages: ChatMessage[], opening: string): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    const role = m.role === "user" ? "user" : "assistant";
    const name = speakerName(m);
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
    messages: withDirection(toApiMessages(req.action === "open" ? [] : req.messages, opening), req.action === "farewell" ? FAREWELL_DIRECTION : ""),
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
  /** The face each person wore last in the conversation so far. */
  lastFaces: Record<string, string> = {},
): ChatMessage[] {
  let previous = "";
  const last = { ...lastFaces };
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
      if (face === last[speaker] || overused.includes(face)) face = varyFace(speaker, face, [last[speaker], ...overused]);
      last[speaker] = face;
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
- React to what you just heard and to each other. Opinions, jokes and quick stories beat questions. At most ONE question in the whole turn — often none.
- They're allowed to be wrong. They don't know market facts, statistics or industry numbers — when they don't know, they say so ("I don't know. We should check."). Never invent facts, numbers, companies or quotes.
- Talk to the user as "you" and to each other by name. Sarcasm is fine; cruelty isn't.
- Emojis: use them the way close friends do — most messages carry one that fits (🍳 😏 🙄 👀 💡 🔥 🤔 😂), never a pile.
- Faces: vary them. Use the whole range (smug, sideeye, nerd, dreamy, nervous, hype, awkward, cool, laugh…), pick what fits THIS line's beat, and don't give the same person the same face twice in a row. In the conversation so far, the word in [brackets] after a name is the face they wore then: it isn't part of what they said, so never write it in the text.`,
    `For every message, pick the facial expression that fits its emotional beat:\n${faces}`,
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
  const direction = req.action === "reply" ? turnDirection(shape, (id) => CAST_BY_ID[id]?.name ?? id) : "";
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
  const lines = applyTurnShape(normalizeBurst(burst?.lines ?? [], undefined, 3, lastFacesOf(req.messages)), shape);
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
function smeText(p: PersonaDefinition, idea: IdeaSnapshot): string {
  if (!p.domainAdaptive) return "";
  if (idea.sme?.role)
    return `For this idea you are here as ${idea.sme.role}${idea.sme.experience ? ` (${idea.sme.experience})` : ""}. Speak from that lived reality: what the work is actually like, day to day. Say plainly where your experience runs out.`;
  return idea.domain
    ? `For this idea you are a subject-matter expert (SME) in ${idea.domain}: speak from how that field actually works (its workflows, buyers, rules and constraints), and say plainly where your knowledge of it runs out.`
    : "";
}

function soloSystem(p: PersonaDefinition, idea: IdeaSnapshot, castId: string): string {
  const c = CAST_BY_ID[castId];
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
    `How to write this turn:
- What you say out loud, as ${st.lines} (each a sentence or two).
- ${st.point}
- At most ONE question in the whole turn, and only a sharp one; sometimes none.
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
): Promise<{ messages: ChatMessage[]; suggestion?: ConversationSuggestion } | null> {
  const castId = p.cast![0];
  const st = stageOf(p);
  const opening = req.idea.hasResearch && st.openingAfterResearch ? st.openingAfterResearch : st.opening;
  const farewell =
    req.action === "farewell"
      ? "[Stage direction: the user has to go now. Say a short, warm goodbye with one parting thought worth carrying (a question, never a verdict).]"
      : "";
  const burst = await completeJSON({
    system: soloSystem(p, req.idea, castId),
    messages: withDirection(toApiMessages(req.action === "open" ? [] : req.messages, opening), farewell),
    schema: SoloBurst,
    // One-person stages keep thinking (low effort): guiding well is where it pays.
    maxTokens: st.maxTokens,
    effort: "low",
    model: conversationModel(),
  });
  const lines = normalizeBurst(
    (burst?.lines ?? []).map((l) => ({ ...l, speaker: castId })),
    [castId],
    st.maxLines,
    lastFacesOf(req.messages),
  );
  if (!lines.length) return null;
  const suggestion = req.action === "reply" ? normalizeSuggestion(p, burst?.referTo ?? "", Boolean(burst?.stoppingPoint)) : undefined;
  return { messages: lines, suggestion };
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
    messages: withDirection(toApiMessages(own, CUSTOMER_OPENING), req.action === "farewell" ? CUSTOMER_FAREWELL : ""),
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
    lastFacesOf(own),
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
const PROVENANCES = ["user_statement", "ai_inference", "assumption", "simulated", "customer_perspective", "unknown"] as const;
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

const CONCLUDE_INSTRUCTION = `The conversation is wrapping up. Reflect honestly on what changed for the idea.
- before: one sentence — the belief before this conversation.
- after: one sentence — the refined belief now. Never overclaim; nothing was proven by talking.
- changes: 2–4 short bullets. newAssumptions / newUnknowns: things surfaced. resolvedUnknowns: usually empty.
- newEvidence: only what this conversation actually produced. Simulated personas use provenance "simulated".
- dimensionUpdates: only dimensions this conversation genuinely moved, with a short note.
Address the user as "you".`;

async function concludeLive(p: PersonaDefinition, req: ConverseRequest): Promise<InvestigationResult | null> {
  const line = (m: ChatMessage) => `${m.role === "user" ? "USER" : speakerName(m) ?? p.name}: ${m.content}`;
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

export async function runLive(req: ConverseRequest): Promise<ConverseResponse> {
  const persona = getPersona(req.personaId);
  if (!persona) return runFallback(req);
  const cast = persona.cast ?? [];

  if (req.action === "conclude") {
    const result = await concludeLive(persona, req);
    return result ? { result, live: true, researched: false } : runFallback(req);
  }

  if (persona.panel) {
    if (!isCustomerId(req.thread)) return runFallback(req);
    const messages = await customerTurn(persona, req, req.thread);
    return messages ? { messages, live: true, researched: false } : runFallback(req);
  }
  if (cast.length === 1) {
    const turn = await soloStageTurn(persona, req);
    return turn ? { ...turn, live: true, researched: false } : runFallback(req);
  }
  const messages = cast.length ? await groupTurn(persona, req) : await singleTurn(persona, req);
  return messages ? { messages, live: true, researched: false } : runFallback(req);
}
