import type { PersonaDefinition } from "../personas";
import type { ConversationRecord, Idea } from "../types";

/**
 * An unfinished conversation with this persona (or one of its old aliases) to
 * pick back up, if any. For people you meet in person (a cast on a stage), a
 * conversation from before they were on the stage — lines nobody in the cast
 * said — can't be shown there, so it isn't resumed: you start afresh and they
 * greet you. (The old conversation stays in your history.)
 */
export function resumableConversation(idea: Pick<Idea, "conversations">, persona: PersonaDefinition): ConversationRecord | undefined {
  const ids = [persona.id, ...(persona.aliases ?? [])];
  const cast = persona.cast ?? [];
  return idea.conversations.find((c) => {
    if (!ids.includes(c.personaId) || c.endedAt || c.messages.length === 0) return false;
    if (!cast.length) return true;
    return c.messages.every((m) => m.role !== "persona" || (m.speaker !== undefined && cast.includes(m.speaker)));
  });
}
