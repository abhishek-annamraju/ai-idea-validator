/**
 * Who talks this turn. Three friends on a sofa don't all answer every time:
 * often one replies and the other just listens, sometimes the other chips in
 * with a two-word reaction, and only now and then do both make a point. The
 * shape is chosen here (not left to the model's habits) and enforced after.
 */

import type { ChatMessage } from "../types";

export type TurnShape =
  | { kind: "solo"; lead: string; quiet: string }
  | { kind: "solo_react"; lead: string; reactor: string }
  | { kind: "both" };

/** Mostly one voice; a quick reaction now and then; both, occasionally. */
const CYCLE: TurnShape["kind"][] = ["solo", "solo_react", "solo", "both", "solo_react", "solo"];

/** A reaction is a reaction: a few words, not a new point. */
export const REACTION_MAX_WORDS = 6;

export function pickTurnShape(messages: ChatMessage[], castIds: string[]): TurnShape {
  if (castIds.length < 2) return { kind: "both" };
  const turn = Math.max(0, messages.filter((m) => m.role === "user").length - 1);
  const kind = CYCLE[turn % CYCLE.length];
  if (kind === "both") return { kind };

  // Whoever you just addressed by name answers; otherwise whoever didn't speak last.
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content.toLowerCase() ?? "";
  const named = castIds.filter((id) => new RegExp(`\\b${id}\\b`, "i").test(lastUser));
  const lastSpeaker = [...messages].reverse().find((m) => m.role === "persona" && m.speaker)?.speaker;
  const lead =
    named.length === 1 ? named[0] : castIds.find((id) => id !== lastSpeaker) ?? castIds[turn % castIds.length];
  const other = castIds.find((id) => id !== lead)!;
  return kind === "solo" ? { kind, lead, quiet: other } : { kind, lead, reactor: other };
}

/** The line for the model, spelling out this turn's shape. */
export function turnDirection(shape: TurnShape, nameOf: (id: string) => string): string {
  if (shape.kind === "solo")
    return `[This turn: ONLY ${nameOf(shape.lead)} speaks (1–2 short texts). ${nameOf(shape.quiet)} stays quiet and just listens this time.]`;
  if (shape.kind === "solo_react")
    return `[This turn: ${nameOf(shape.lead)} responds (1–2 short texts). ${nameOf(shape.reactor)} may add at most ONE tiny reaction of 1–${REACTION_MAX_WORDS} words (like "fair 😂", "exactly 👆", "🙄", "ok true"), not a new point.]`;
  return `[This turn: both can speak, in any order, 2–4 short texts in total.]`;
}

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/** Hold the model to the shape: drop anyone who should have stayed quiet or talked too long. */
export function applyTurnShape(lines: ChatMessage[], shape: TurnShape): ChatMessage[] {
  if (shape.kind === "both" || lines.length === 0) return lines;
  const lead = lines.some((l) => l.speaker === shape.lead) ? shape.lead : lines[0].speaker;
  const fromLead = lines.filter((l) => l.speaker === lead).slice(0, 2);
  if (shape.kind === "solo") return fromLead;
  const reaction = lines.find((l) => l.speaker !== lead && words(l.content) <= REACTION_MAX_WORDS);
  if (!reaction) return fromLead;
  // Keep the order they were said in.
  return lines.filter((l) => fromLead.includes(l) || l === reaction);
}
