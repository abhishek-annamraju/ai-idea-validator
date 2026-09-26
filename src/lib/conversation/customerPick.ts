import { z } from "zod/v4";
import { completeJSON, conversationModel } from "../ai/claude";
import { offlineTrio } from "../customers";
import type { CustomerTrio } from "../types";
import type { IdeaSnapshot } from "./contract";

/**
 * Who Mira, Asha and Rohan are for this idea. The archetypes are fixed (the
 * existing solution user, the AI early adopter, the B2B buyer); their actual
 * occupation, industry, place and situation come from the idea and what the
 * investigation has found about who has the problem.
 */

const Who = z.object({
  role: z.string().describe("who they are here, with an article, specific (e.g. \"a therapy client in Bengaluru who has tried three wellbeing apps\")"),
  situation: z.string().describe("one or two short sentences: their situation, and how they deal with the problem today"),
  detail: z.string().describe("Mira: what she uses today (in general terms). Asha: the kinds of tools she tries. Rohan: his organisation and which buying role he plays (user / budget owner / approver / administrator / economic buyer) and who else signs off"),
});

const Pick = z.object({ mira: Who, asha: Who, rohan: Who });

const SYSTEM = `You cast three customers for private customer-discovery calls about an idea. Their archetypes are fixed:
- MIRA: the EXISTING SOLUTION USER. She already solves the problem somehow (a competitor, another app, a professional or service, a manual workflow, spreadsheets, an agency, several tools) and has lived with it.
- ASHA: the AI / INNOVATION EARLY ADOPTER. She tries new AI tools early and is curious but critical.
- ROHAN: the B2B BUYER / ORGANISATIONAL DECISION MAKER. Pick the most relevant buying role for this idea (employee wellbeing: HR / People leader; procurement: Chief Procurement Officer; cybersecurity: CISO or IT leader; manufacturing: plant or operations leader; developer tools: engineering leader; marketing software: marketing leader; finance software: CFO; healthcare: hospital administrator; education: school administrator; legal software: General Counsel; logistics: supply chain leader…). If the idea is consumer-first, pick the organisation most likely to buy it on people's behalf (an employer, school, clinic, insurer, platform). Say which buying role he plays: user, budget owner, approver, administrator or economic buyer, and who else signs off.
Make each specific (occupation, industry, place, life stage or company size where meaningful), grounded in the idea and in what the investigation found about who has the problem. Never invent statistics, brand names or facts; describe tools in general terms.`;

const clean = (t: unknown, n: number) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim().slice(0, n) : "");

export function normalizeTrio(out: z.infer<typeof Pick> | null, idea: IdeaSnapshot): CustomerTrio {
  const fallback = offlineTrio(idea);
  const one = (id: keyof CustomerTrio) => {
    const role = clean(out?.[id]?.role, 140);
    return role ? { role, situation: clean(out?.[id]?.situation, 260), detail: clean(out?.[id]?.detail, 220) } : fallback[id];
  };
  return { mira: one("mira"), asha: one("asha"), rohan: one("rohan") };
}

export async function pickCustomerTrio(idea: IdeaSnapshot): Promise<CustomerTrio> {
  const context = [
    `IDEA: ${idea.headline}`,
    idea.pitch && `IN THE USER'S WORDS: "${idea.pitch}"`,
    idea.problem && `PROBLEM: ${idea.problem}`,
    idea.users && `WHO IT'S FOR: ${idea.users}`,
    idea.domain && `DOMAIN: ${idea.domain}`,
    idea.knowledge && `WHAT THE INVESTIGATION HAS ESTABLISHED:\n${idea.knowledge}`,
    idea.documents && `DOCUMENTS THE FOUNDER SHARED (digests):\n${idea.documents}`,
  ]
    .filter(Boolean)
    .join("\n");
  const out = await completeJSON({
    system: SYSTEM,
    messages: [{ role: "user", content: context }],
    schema: Pick,
    maxTokens: 900,
    thinking: "off",
    model: conversationModel(),
  });
  return normalizeTrio(out, idea);
}
