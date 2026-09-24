/**
 * The in-person stage: Kai and Maya in your living room, or Remy at the café,
 * in the room with you, not texting. This module holds the pure logic behind
 * it — who's speaking, what's in each person's speech bubble, and the face
 * everyone wears right now (including how a listener *reacts* to whoever is
 * talking) — plus spoken-pace timing.
 */

import { CAST_BY_ID, hasFace, isExpression, type Expression } from "./buddies";
import type { ChatMessage } from "./types";

/** How the listener's face responds to the speaker's expression. */
const REACTIONS: Record<string, Record<string, string>> = {
  kai: {
    wave: "wave",
    grin: "smug",
    laugh: "grin",
    cheer: "sideeye",
    think: "sip",
    idea: "think",
    point: "awkward",
    confused: "think",
    surprised: "confused",
    thumbsup: "cool",
    smug: "sideeye",
    sideeye: "smug",
    awkward: "laugh",
    nerd: "sleepy",
    laptop: "sip",
    dreamy: "sideeye",
    cool: "smug",
    chill: "chill",
    sip: "chill",
    sleepy: "laugh",
    annoyed: "smug",
    nervous: "hmm",
    hmm: "sip",
    study: "snore",
    hug: "awkward",
    love: "sideeye",
    blush: "smug",
    amazed: "surprised",
    hype: "annoyed",
    snore: "annoyed",
  },
  maya: {
    wave: "wave",
    grin: "grin",
    laugh: "laugh",
    cheer: "cheer",
    think: "think",
    idea: "think",
    point: "thumbsup",
    confused: "nerd",
    surprised: "think",
    thumbsup: "grin",
    smug: "sideeye",
    sideeye: "laugh",
    awkward: "grin",
    nerd: "nerd",
    laptop: "think",
    dreamy: "dreamy",
    cool: "grin",
    chill: "chill",
    sip: "laptop",
    sleepy: "sideeye",
    annoyed: "laugh",
    nervous: "nervous",
    hmm: "hmm",
    study: "study",
    hug: "hug",
    love: "blush",
    blush: "grin",
    amazed: "amazed",
    hype: "hype",
    snore: "annoyed",
  },
  // The Research Triplets react to each other in their own ways.
  naya: {
    laugh: "laugh", idea: "think", explain: "listen", grin: "content", determined: "determined", hmm: "hmm",
    surprised: "idea", think: "sip", tablet: "think", reading: "sip", laptop: "sip", cheer: "laugh",
    listen: "content", sip: "listen", content: "listen", dreamy: "content",
  },
  aarini: {
    laugh: "laugh", idea: "think", determined: "grin", hmm: "think", surprised: "reading", think: "laptop",
    tablet: "laptop", listen: "dreamy", explain: "grin", cheer: "laugh", content: "grin", sip: "reading",
    dreamy: "listen", grin: "explain", reading: "think", laptop: "reading",
  },
  vera: {
    laugh: "laugh", idea: "think", explain: "hmm", grin: "sip", determined: "cheer", hmm: "think",
    surprised: "surprised", think: "tablet", reading: "laptop", laptop: "tablet", listen: "sip",
    content: "sip", dreamy: "hmm", cheer: "cheer", sip: "tablet", tablet: "think",
  },
};

const RESTING: Record<string, Expression> = { kai: "chill", maya: "dreamy" };

export function reactionFace(listener: string, speakerEmotion: string | undefined): string {
  const e = speakerEmotion || "grin";
  const reacted = REACTIONS[listener]?.[e] ?? (isExpression(e) ? undefined : REACTIONS[listener]?.grin);
  if (reacted && hasFace(listener, reacted)) return reacted;
  return RESTING[listener] ?? CAST_BY_ID[listener]?.moods.usual ?? "grin";
}

export interface CastOnStage {
  id: string;
  face: string;
  /** This person's lines in the current exchange (since you last spoke), newest last, ≤2. */
  lines: ChatMessage[];
  /** They said the most recent line. */
  speaking: boolean;
  /** Pondering before anyone answers (shown as a thought cloud, never "typing…"). */
  thinking: boolean;
}

export interface StageState {
  cast: CastOnStage[];
  /** What you said last (the exchange everyone is responding to), if anything. */
  lastUser?: ChatMessage;
  /** A system note (e.g. connection hiccup) raised in the current exchange. */
  note?: ChatMessage;
}

export function stageState(
  castIds: string[],
  visible: ChatMessage[],
  opts: { awaiting: boolean; userTyping: boolean },
): StageState {
  let lastUserIdx = -1;
  for (let i = visible.length - 1; i >= 0; i--) {
    if (visible[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }
  const exchange = visible.slice(lastUserIdx + 1);
  const spoken = exchange.filter((m) => m.role === "persona" && m.speaker);
  const latest = spoken[spoken.length - 1];
  // Faces react to the conversation as a whole, so fall back to the last line anyone said.
  const lastLine = latest ?? [...visible].reverse().find((m) => m.role === "persona" && m.speaker);

  const cast = castIds.map((id): CastOnStage => {
    const lines = spoken.filter((m) => m.speaker === id).slice(-2);
    const speaking = Boolean(latest && latest.speaker === id);
    const moods = CAST_BY_ID[id]?.moods ?? { usual: "grin", pondering: "think", listening: "sip", greeting: "wave" };
    let face: string;
    // mulling over what you said; listening while you type (not waiting to talk)
    if (opts.awaiting) face = moods.pondering;
    else if (opts.userTyping) face = moods.listening;
    else if (lastLine?.speaker === id) face = hasFace(id, lastLine.emotion) ? lastLine.emotion : moods.usual;
    else if (lastLine) face = reactionFace(id, lastLine.emotion);
    else face = moods.greeting;
    return { id, face, lines, speaking, thinking: opts.awaiting };
  });

  const note = [...exchange].reverse().find((m) => m.role === "system");
  return { cast, lastUser: lastUserIdx >= 0 ? visible[lastUserIdx] : undefined, note };
}

/**
 * How long it takes to *say* a line — the words appear at this pace. An
 * unhurried speaking speed (~55ms a character), so you can read along as they talk.
 */
export function speakDuration(text: string): number {
  return Math.min(7000, Math.max(1200, text.length * 55));
}

/** Gap from one line starting to the next starting: say it, then give you time to take it in. */
export function beatAfter(text: string): number {
  return speakDuration(text) + Math.min(4500, Math.max(1500, text.length * 22));
}

/** A breath before the first reply lands, after they've been thinking. */
export const FIRST_LINE_PAUSE = 700;
