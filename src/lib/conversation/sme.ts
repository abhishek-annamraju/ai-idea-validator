import { z } from "zod/v4";
import { completeJSON, conversationModel } from "../ai/claude";
import type { SmePerspective } from "../types";
import type { IdeaSnapshot } from "./contract";

/**
 * Who the SME should be for this idea. The SME isn't a fixed archetype: she's
 * whoever has lived the world the idea enters (a doctor, a plant manager, a
 * procurement head, a farmer…). We ask "whose real-world perspective would
 * change our understanding of this idea most?" and bring that one in first,
 * with a few others worth hearing next.
 */

const Pick = z.object({
  role: z.string().describe('who she is here, with an article: e.g. "a hospital procurement head", "an airline operations controller", "a restaurant owner-chef"'),
  experience: z.string().describe('one short line of lived experience: e.g. "25 years running procurement for a hospital group"'),
  why: z.string().describe("one sentence: why this lived reality would change the user's understanding most right now, tied to the biggest open question"),
  alternates: z
    .array(z.object({ role: z.string(), lens: z.string().describe('what reality they bring, e.g. "workflow reality", "buying reality"') }))
    .describe("up to 3 other lived perspectives worth hearing next, if the idea crosses domains; otherwise empty"),
});

const SYSTEM = `You choose the subject-matter expert (SME) for an idea-investigation app. The SME is a person with deep, first-hand, lived experience of the domain, workflow, community or environment the idea touches: not necessarily a technical expert. Depending on the idea: a doctor, nurse, pilot, farmer, teacher, plant manager, procurement head, lawyer, social worker, restaurant owner, fleet manager, site engineer, claims professional…

Ask: whose real-world perspective would change our understanding of this idea MOST right now? Use what's already known (the research report, the biggest open questions). Pick one for now; list up to 3 others only if the idea genuinely crosses domains (e.g. an AI tool for hospitals: doctor → clinical reality, nurse → workflow reality, administrator → operational reality, procurement head → buying reality). Be specific ("a hospital procurement head", not "a healthcare expert"). Never invent facts about the idea.`;

function clean(t: unknown, n: number): string {
  return typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, n) : "";
}

export function normalizeSme(out: z.infer<typeof Pick> | null, idea: IdeaSnapshot): SmePerspective {
  const role = clean(out?.role, 90);
  if (!role) return offlineSme(idea);
  const seen = new Set([role.toLowerCase()]);
  const alternates = (out?.alternates ?? [])
    .map((a) => ({ role: clean(a.role, 90), lens: clean(a.lens, 60) }))
    .filter((a) => a.role && !seen.has(a.role.toLowerCase()) && seen.add(a.role.toLowerCase()))
    .slice(0, 3);
  return { role, experience: clean(out?.experience, 160), why: clean(out?.why, 240), alternates };
}

/** Without the live engine: someone who works in the idea's field. */
export function offlineSme(idea: IdeaSnapshot): SmePerspective {
  const field = idea.domain?.trim();
  return {
    role: field ? `a seasoned ${field} practitioner` : "a seasoned practitioner in this field",
    experience: "decades of hands-on work in it",
    why: "Someone who has done this work every day will see what the idea looks like from the inside.",
    alternates: [],
  };
}

export async function pickSmePerspective(idea: IdeaSnapshot): Promise<SmePerspective> {
  const context = [
    `IDEA: ${idea.headline}`,
    idea.pitch && `IN THE USER'S WORDS: "${idea.pitch}"`,
    idea.problem && `PROBLEM: ${idea.problem}`,
    idea.users && `WHO IT'S FOR: ${idea.users}`,
    idea.domain && `DOMAIN: ${idea.domain}`,
    idea.openUnknowns.length && `OPEN QUESTIONS: ${idea.openUnknowns.slice(0, 8).join("; ")}`,
    idea.knowledge && `WHAT'S KNOWN SO FAR:\n${idea.knowledge}`,
    idea.documents && `DOCUMENTS THE FOUNDER SHARED (digests):\n${idea.documents}`,
  ]
    .filter(Boolean)
    .join("\n");
  const out = await completeJSON({
    system: SYSTEM,
    messages: [{ role: "user", content: context }],
    schema: Pick,
    maxTokens: 500,
    thinking: "off",
    model: conversationModel(),
  });
  return normalizeSme(out, idea);
}
