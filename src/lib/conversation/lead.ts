import type { ChatMessage } from "../types";

/**
 * Who drives the conversation. The people you meet lead it: most turns end
 * with them moving on to the next thing worth figuring out (from their
 * agenda), so you only have to answer. Every few turns they hand you the
 * wheel instead, to take it somewhere new. Roughly 80% them, 20% you.
 */
export const HAND_OVER_EVERY = 5;

/** This reply: do they lead (true), or hand the wheel to you (false)? */
export function leadsThisTurn(messages: ChatMessage[]): boolean {
  const yours = messages.filter((m) => m.role === "user").length;
  return yours === 0 || yours % HAND_OVER_EVERY !== 0;
}

/**
 * The agenda item to open next, if the current thread has run its course: it
 * moves on every two of your replies, so over a conversation they raise every
 * topic themselves.
 */
export function nextTopic(messages: ChatMessage[], agenda: string[]): string | null {
  if (!agenda.length) return null;
  const yours = messages.filter((m) => m.role === "user").length;
  return agenda[Math.floor(yours / 2) % agenda.length];
}

/** The discussion dimensions a persona leads you through, as a checklist for the model. */
export function agendaText(agenda: string[]): string {
  if (!agenda.length) return "";
  return `YOUR AGENDA (the ground you cover with the user, in whatever order the conversation makes natural):
${agenda.map((a) => `- ${a}`).join("\n")}
Cover the ground: move on to a dimension you haven't discussed once one has been explored (2–3 exchanges), and don't circle back to one you've covered unless the user does. Keep a thread going when it's genuinely revealing something. Raise these yourselves: the user shouldn't have to be the one who brings them up.`;
}

/**
 * The stage direction for this reply. `who` names the speaker(s), so a group
 * knows one of them does the leading; `style` says how a lead sounds for
 * this persona (a question, a scenario, a customer's own worry…).
 */
export function leadDirection(messages: ChatMessage[], who = "you", style = "ONE clear question (or a quick concrete 'what if')", agenda: string[] = []): string {
  if (!leadsThisTurn(messages))
    return `[This turn: hand the wheel to the user. React to what they said, then invite them, in your own words, to take the conversation wherever they want next: a new angle, a worry, something from their own experience. No question of your own beyond that invitation.]`;
  const next = nextTopic(messages, agenda);
  return `[This turn: ${who} LEAD the conversation. First react to what the user said (if they asked something, answer it properly; if they raised a new topic, stay with it this turn). Then move it forward yourselves: end the turn with ${style} about the next thing worth figuring out from your agenda, so the user only has to answer. Never end on a statement that leaves the user wondering what to say.${
    next ? ` If the current thread has run its course, open this one yourselves next (unless it's already been covered): ${next}.` : ""
  }]`;
}
