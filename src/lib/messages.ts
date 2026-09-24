/**
 * Real-world messages: texts from the people in your investigation, arriving on
 * the phone that sits in your Observatory. Your friends read your idea and say
 * they're coming over; later a mentor offers to meet. These are meant to feel
 * like people actually texting you, not system notifications.
 *
 * Everything here is generic. Senders are resolved from configuration (the
 * buddy cast and persona definitions), so any future persona with a `contact`
 * entry can text you without UI changes.
 */

import { BUDDY_CAST, CAST_BY_ID, buddySprite } from "./buddies";
import { PERSONAS, canonicalPersonaId, getPersona } from "./personas";
import { RESEARCHER_BY_ID, RESEARCH_TEAM, isResearcherId } from "./research/team";
import { redactPii } from "./pii";
import type { Idea, InvestigationMessage, MessageSenderType, MessageTrigger } from "./types";

// ---------------------------------------------------------------------------
// Who can text you
// ---------------------------------------------------------------------------

export type SenderAvatar = { kind: "image"; src: string } | { kind: "emoji"; emoji: string; token: string };

export interface MessageSender {
  id: string;
  name: string;
  type: MessageSenderType;
  avatar: SenderAvatar;
  /** Who they are to you. */
  relationship: string;
  /** Their personality, for writing in character. */
  personality: string;
  /** How they write texts. */
  texting: string;
  /** Their go-to emoji, for a text that somehow arrives without one. */
  emoji: string;
}

export function getSender(id: string): MessageSender | undefined {
  // Your research team texts when they find something.
  if (isResearcherId(id)) {
    const r = RESEARCHER_BY_ID[id];
    return {
      id: r.id,
      name: r.name,
      type: "contact",
      avatar: { kind: "emoji", emoji: r.emoji, token: r.token },
      relationship: `${r.name}, your ${r.title.toLowerCase()} researcher.`,
      personality: r.personality,
      texting: "Brief, specific, a little excited when something's interesting. One emoji at most.",
      emoji: "🔎",
    };
  }
  // Kai and Maya text as your friends; anyone else texts as their persona.
  const cast = BUDDY_CAST.find((c) => c.id === id);
  if (cast) {
    const other = BUDDY_CAST.filter((c) => c.id !== id).map((c) => c.name);
    return {
      id: cast.id,
      name: cast.name,
      type: "friend",
      avatar: { kind: "image", src: buddySprite(cast.id, "wave") },
      relationship: `One of your two closest friends${other.length ? ` (the other is ${other.join(" and ")})` : ""}. A ${cast.occupation}. You sent them your idea.`,
      personality: cast.vibe,
      texting: cast.texting,
      emoji: cast.emoji,
    };
  }
  const persona = getPersona(id);
  if (persona?.contact) {
    return {
      id: persona.id,
      name: persona.contact.name,
      type: persona.id === "mentor" ? "mentor" : "contact",
      // Someone you meet in person shows up with their face; others with an emoji.
      avatar:
        persona.cast?.length === 1 && CAST_BY_ID[persona.cast[0]]
          ? { kind: "image", src: buddySprite(persona.cast[0], CAST_BY_ID[persona.cast[0]].moods.greeting) }
          : { kind: "emoji", emoji: persona.emoji, token: persona.token },
      relationship: persona.contact.relationship,
      personality: `${persona.tone}. ${persona.lens}`,
      texting: persona.contact.texting,
      emoji: persona.contact.emoji ?? persona.emoji,
    };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Threads and when messages are due
// ---------------------------------------------------------------------------

export interface TriggerPlan {
  trigger: MessageTrigger;
  /** The conversation this lands in (a persona id). */
  threadId: string;
  /** Who texts, in order. */
  senderIds: string[];
}

/** Everyone who texts in a thread: the persona's cast for a group, else the persona. */
export function threadSenders(threadId: string): string[] {
  if (threadId === "researcher") return RESEARCH_TEAM.map((r) => r.id);
  const persona = getPersona(threadId);
  if (persona?.cast?.length) return persona.cast;
  return persona?.contact ? [persona.id] : [];
}

function visited(idea: Idea, personaId: string, ended = false): boolean {
  return idea.conversations.some(
    (c) => canonicalPersonaId(c.personaId) === personaId && (!ended || Boolean(c.endedAt)),
  );
}

/**
 * The next message the journey calls for, if any. One at a time, so the
 * texts arrive in context rather than all at once:
 * - a new idea your buddies haven't been over for yet: they text that they're coming
 * - after their visit: the mentor offers to meet (unless you've already seen them)
 * - you replied to the mentor: they suggest a time
 */
export function dueTrigger(idea: Idea): TriggerPlan | null {
  const msgs = idea.messages ?? [];
  const has = (t: MessageTrigger) => msgs.some((m) => m.context.trigger === t);

  if (!has("buddies_arrival") && !visited(idea, "buddies") && threadSenders("buddies").length) {
    return { trigger: "buddies_arrival", threadId: "buddies", senderIds: threadSenders("buddies") };
  }
  // Once you've been talking with your buddies for a bit (or they've gone home),
  // the mentor gets in touch, so the phone buzzes while they're still over.
  const buddyTurns = idea.conversations
    .filter((c) => canonicalPersonaId(c.personaId) === "buddies")
    .reduce((n, c) => n + c.messages.filter((m) => m.role === "user").length, 0);
  const buddiesDone = visited(idea, "buddies", true) || buddyTurns >= MENTOR_AFTER_TURNS;
  if (buddiesDone && !has("mentor_followup") && !visited(idea, "mentor") && getSender("mentor")) {
    return { trigger: "mentor_followup", threadId: "mentor", senderIds: ["mentor"] };
  }
  const mentorThread = msgs.filter((m) => m.threadId === "mentor");
  const last = mentorThread[mentorThread.length - 1];
  if (last?.context.trigger === "user_reply" && !has("mentor_confirm") && !visited(idea, "mentor")) {
    return { trigger: "mentor_confirm", threadId: "mentor", senderIds: ["mentor"] };
  }
  return null;
}

/** How many things you say to your buddies before the mentor texts. */
export const MENTOR_AFTER_TURNS = 2;

/** Triggers that pick the phone up for you (the first texts of a new idea). */
export const AUTO_OPEN_TRIGGERS: MessageTrigger[] = ["buddies_arrival"];

/** Things you can text back: short, and your own words, so they're fixed options. */
export function quickReplies(idea: Idea, threadId: string): string[] {
  const thread = (idea.messages ?? []).filter((m) => m.threadId === threadId);
  const last = thread[thread.length - 1];
  if (!last || last.senderType === "you") return [];
  if (last.context.trigger === "buddies_arrival" && !visited(idea, "buddies")) return ["See you later 👋", "Bring snacks 🍕"];
  if (last.context.trigger === "mentor_followup") return ["On my way soon 🏃", "Tomorrow works 👍"];
  return [];
}

/**
 * Where a thread can take you: once someone's said they're coming (or you've
 * agreed a time), a link to go and meet them. Null while there's nothing to act on.
 */
export function threadAction(idea: Idea, threadId: string): { personaId: string; label: string } | null {
  const persona = getPersona(threadId);
  if (!persona || visited(idea, persona.id, true)) return null;
  const thread = (idea.messages ?? []).filter((m) => m.threadId === threadId);
  const ready = thread.some((m) => m.context.trigger === "buddies_arrival" || m.context.trigger === "mentor_confirm");
  if (!ready) return null;
  const place = persona.environment.name.charAt(0).toLowerCase() + persona.environment.name.slice(1);
  return { personaId: persona.id, label: `Head to ${place} →` };
}

export interface ThreadSummary {
  threadId: string;
  title: string;
  senders: MessageSender[];
  messages: InvestigationMessage[];
  last: InvestigationMessage;
  unread: number;
}

export function threadsOf(idea: Idea): ThreadSummary[] {
  const byThread = new Map<string, InvestigationMessage[]>();
  for (const m of idea.messages ?? []) {
    byThread.set(m.threadId, [...(byThread.get(m.threadId) ?? []), m]);
  }
  return [...byThread.entries()]
    .map(([threadId, messages]) => {
      const senders = threadSenders(threadId).map(getSender).filter(Boolean) as MessageSender[];
      return {
        threadId,
        // A group with a name ("Research team") goes by it; friends go by theirs.
        title:
          (senders.length > 2 && getPersona(threadId)?.contact?.name) || senders.map((s) => s.name).join(" & ") || messages[0].senderName,
        senders,
        messages,
        last: messages[messages.length - 1],
        unread: messages.filter((m) => !m.read && m.senderType !== "you").length,
      };
    })
    .sort((a, b) => b.last.timestamp - a.last.timestamp);
}

// ---------------------------------------------------------------------------
// Keeping generated texts safe and human
// ---------------------------------------------------------------------------

/** Words that give the game away: these people are texting you, not "an AI". */
const OFF_LIMITS =
  /\b(as an ai|ai agent|ai assistant|language model|llm|persona|personas|simulat\w*|system prompt|chatbot persona|role-?play|nex|claude|anthropic|investigation (?:app|system|platform))\b/i;

/**
 * Clean a generated text for display, or return null if it can't be shown.
 * Strips markdown/links/private details, keeps at most three short bubbles.
 */
export function sanitizeMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let t = raw.replace(/\r/g, "").trim();
  t = t.replace(/^["“”']+|["“”']+$/g, ""); // wrapping quotes
  t = t.replace(/https?:\/\/\S+|www\.\S+/gi, ""); // no links
  t = t.replace(/\*\*|__|`|^#+\s*/gm, "").replace(/(^|\s)\*(\S[^*]*\S)\*(?=\s|$)/g, "$1$2");
  t = redactPii(t).redacted;
  if (!t || OFF_LIMITS.test(t) || /\[redacted/i.test(t)) return null;
  const bubbles = t
    .split(/\n\s*\n|\n/)
    .map((b) => b.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((b) => (b.length > 240 ? `${b.slice(0, 237).replace(/\s+\S*$/, "")}…` : b));
  const out = bubbles.join("\n\n");
  return out.length >= 2 ? out : null;
}

/** When your friends are coming: always today if there's still an evening left. */
export function laterPhrase(hour: number): string {
  if (hour < 18) return "this evening";
  if (hour < 22) return "tonight, in a bit";
  return "tomorrow evening";
}

/** Real texts are short: friends say "coming over tonight 🙌", not paragraphs. */
export const MAX_TEXT_WORDS: Record<string, number> = { friend: 14, mentor: 24, contact: 24 };

const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/**
 * Trim a text down to a texting length: keep whole sentences from the start
 * while they fit; if even the first is too long, cut it at the limit.
 */
export function shortenText(text: string, maxWords: number): string {
  const flat = text.replace(/\s*\n+\s*/g, " ").trim();
  if (wordCount(flat) <= maxWords) return text.trim();
  const sentences = flat.match(/[^.!?…]+[.!?…]*[\s\p{Extended_Pictographic}\uFE0F\u200D]*/gu) ?? [flat];
  let out = "";
  for (const sen of sentences) {
    const next = `${out} ${sen}`.trim();
    if (wordCount(next) > maxWords) break;
    out = next;
  }
  if (!out) out = `${flat.split(/\s+/).slice(0, maxWords).join(" ").replace(/[,;:]$/, "")}…`;
  return out.trim();
}

/** Anything pictographic counts as an emoji. */
export function hasEmoji(text: string): boolean {
  return /\p{Extended_Pictographic}/u.test(text);
}

/** Texts from friends always carry an emoji: if one slipped through without, add their go-to. */
export function ensureEmoji(text: string, sender?: Pick<MessageSender, "emoji">): string {
  if (hasEmoji(text) || !sender?.emoji) return text;
  return `${text} ${sender.emoji}`;
}

export interface DraftText {
  senderId: string;
  message: string;
}

/**
 * Very short, generic texts for when generation isn't available or fails.
 * Deliberately plain: the real ones are written for your actual idea. Group
 * threads get a little back-and-forth, turn by turn.
 */
export function fallbackTexts(trigger: MessageTrigger, senderIds: string[], hour: number): DraftText[] {
  const later = laterPhrase(hour);
  const [a, b] = senderIds;
  if (trigger === "buddies_arrival" && a && b) {
    return [
      { senderId: a, message: "Read your idea 👀 Opinions pending." },
      { senderId: b, message: "Just read it too 😊 There's something here!" },
      { senderId: a, message: `We're coming over ${later}. I'm bringing food 🍲` },
      { senderId: b, message: `See you ${later}! ✨` },
    ];
  }
  const one = (message: string) => senderIds.slice(0, 1).map((senderId) => ({ senderId, message }));
  if (trigger === "buddies_arrival") return one(`Read it 👀 Coming over ${later}!`);
  if (trigger === "mentor_followup") return one("Hi! I read through your notes 🙂 Worth a proper chat. Free later today, or tomorrow?");
  if (trigger === "mentor_confirm") return one("Great. See you at the café, I'll grab us a table ☕");
  return one("👍");
}

let seq = 0;
export function makeMessage(
  idea: Pick<Idea, "id">,
  threadId: string,
  sender: Pick<MessageSender, "id" | "name" | "type">,
  content: string,
  context: InvestigationMessage["context"],
  timestamp = Date.now(),
): InvestigationMessage {
  seq += 1;
  return {
    id: `msg_${timestamp.toString(36)}_${seq}`,
    ideaId: idea.id,
    threadId,
    senderId: sender.id,
    senderName: sender.name,
    senderType: sender.type,
    content,
    timestamp,
    read: sender.type === "you",
    context,
  };
}

/** Personas that can text (for docs/tests): the buddy cast plus anyone with a contact entry. */
export function textingSenderIds(): string[] {
  return [...BUDDY_CAST.map((c) => c.id), ...PERSONAS.filter((p) => p.contact).map((p) => p.id)];
}
