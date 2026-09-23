import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { claudeAvailable, completeJSON } from "@/lib/ai/claude";
import { sanitizeForExternal } from "@/lib/pii";
import { fallbackMessage, getSender, laterPhrase, sanitizeMessage, type MessageSender } from "@/lib/messages";
import type { MessageTrigger } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Writes the texts that arrive on your Observatory phone: short, human messages
 * from the people in your investigation, grounded in your actual idea and what
 * has happened so far. Senders are resolved here from configuration (never
 * trusted from the client), everything user-authored is re-scrubbed for private
 * details, and every generated text is sanitised before it's returned. If
 * anything goes wrong, each sender gets a very short generic text instead.
 */

export interface MessagesRequest {
  trigger: MessageTrigger;
  senderIds: string[];
  idea: {
    mode: string;
    headline: string;
    pitch: string;
    understanding: string;
    openQuestions: string[];
    openAssumptions: string[];
  };
  /** The most recent finished conversation, if any. */
  lastConversation?: { with: string; before: string; after: string; changes: string[] };
  /** Why this person is worth talking to now (for the mentor). */
  reason?: string;
  /** Earlier texts in this thread, oldest first. */
  thread: { from: string; content: string }[];
  /** The user's local hour (0–23) and a readable local time, for "this evening" vs "tomorrow". */
  localHour: number;
  localTime: string;
}

export interface GeneratedText {
  senderId: string;
  message: string;
  tone: string;
  purpose: string;
}

const Output = z.object({
  messages: z.array(
    z.object({
      senderId: z.string().describe("id of who sends this text"),
      message: z.string().describe("the text itself; use a blank line to split into 2–3 bubbles if natural"),
      tone: z.string().describe("one or two words, e.g. teasing, warm, encouraging"),
      purpose: z.string().describe("a few words on what the text is for"),
    }),
  ),
});

const TRIGGER_BRIEF: Record<MessageTrigger, (req: MessagesRequest) => string> = {
  buddies_arrival: (r) =>
    `The user just sent their idea to their two closest friends, who have both read it. Each friend sends ONE text: they've read it, a quick in-character first reaction to THIS idea (the skeptic teases or doubts one specific thing; the warm one notices the one thing most worth talking about), and that they're coming over ${laterPhrase(r.localHour)} to talk it through properly. Don't debate the idea by text; save that for in person. They may mention each other lightly (they've texted each other about it).`,
  mentor_followup: (r) =>
    `The user shared their notes with their mentor: the idea and where their thinking landed after talking it through with their friends. The mentor texts to suggest meeting, ideally tomorrow, because there's enough here for a useful conversation. Mention ONE specific open thread worth digging into (a question, not a verdict)${r.reason ? `. Why a mentor is useful now: ${r.reason}` : ""}.`,
  mentor_confirm: () =>
    `The user just replied to the mentor's offer to meet (their reply is the last text in the thread). The mentor confirms warmly and proposes a simple, specific plan, like coffee at a time tomorrow. One short text.`,
  user_reply: () => `Reply briefly and naturally.`,
};

const SYSTEM = `You write the text messages (iMessage/WhatsApp style) that real people in the user's life send them about an idea the user is exploring. It must feel like "your friend actually texted you", not a notification.

Rules:
- Short and human, like a real text: usually 1–2 short bubbles, never more than 3 (separate bubbles with a blank line). Under 45 words per sender.
- Write to the user as "you". Sound like the sender: follow their personality and texting style exactly.
- Reference the actual idea naturally (in your own casual words, not the user's full pitch).
- Never invent facts about the sender (no made-up jobs, stories, experiences, companies or numbers).
- Never claim the sender did something they haven't. They have only read what the user shared (and, for the mentor, the user's notes). Nobody has researched, tested, or talked to customers.
- Never include private details (names of other people, emails, phone numbers, addresses, links).
- Never mention AI, agents, apps, systems, personas, simulations, prompts or anything behind the scenes. These are just people texting.
- No corporate polish, no hashtags, no sign-offs like "Best,". Emojis sparingly, only where that person would use them.
- Plain text only. No markdown, no quotes around the message.

Return one entry per requested sender, in the order given, using their exact senderId.`;

function describeSender(s: MessageSender): string {
  return `- senderId "${s.id}", saved in the user's phone as "${s.name}". Who they are: ${s.relationship} Personality: ${s.personality} Texting style: ${s.texting}`;
}

export async function POST(req: NextRequest) {
  let body: MessagesRequest;
  try {
    body = (await req.json()) as MessagesRequest;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!body?.trigger || !TRIGGER_BRIEF[body.trigger] || !Array.isArray(body.senderIds) || !body.idea) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const senders = body.senderIds.map(getSender).filter(Boolean).slice(0, 4) as MessageSender[];
  if (!senders.length) return NextResponse.json({ error: "Unknown sender" }, { status: 400 });

  const hour = Number.isFinite(body.localHour) ? Math.min(23, Math.max(0, Math.floor(body.localHour))) : 12;
  const fallback = (): GeneratedText[] =>
    senders.map((s, i) => ({
      senderId: s.id,
      message: fallbackMessage(body.trigger, i, hour),
      tone: "casual",
      purpose: body.trigger.replace(/_/g, " "),
    }));

  if (!claudeAvailable()) return NextResponse.json({ messages: fallback(), live: false });

  const safe = (t?: string) => sanitizeForExternal(t || "").safe.slice(0, 1200);
  const list = (xs?: string[]) => (xs ?? []).slice(0, 5).map((x) => `- ${safe(x)}`).join("\n") || "- (none yet)";
  const conv = body.lastConversation;
  const context = [
    `WHO IS TEXTING:\n${senders.map(describeSender).join("\n")}`,
    `WHAT'S HAPPENING: ${TRIGGER_BRIEF[body.trigger](body)}`,
    `It's currently ${safe(body.localTime) || "daytime"} for the user.`,
    `THE IDEA (${body.idea.mode} idea): ${safe(body.idea.headline)}\nIn the user's words: "${safe(body.idea.pitch)}"\nCurrent understanding: ${safe(body.idea.understanding)}`,
    `Open questions:\n${list(body.idea.openQuestions)}\nUntested assumptions:\n${list(body.idea.openAssumptions)}`,
    conv &&
      `LATEST CONVERSATION (with ${safe(conv.with)}):\nBefore: ${safe(conv.before)}\nAfter: ${safe(conv.after)}\nWhat changed:\n${list(conv.changes)}`,
    body.thread?.length &&
      `EARLIER TEXTS IN THIS THREAD (oldest first):\n${body.thread
        .slice(-8)
        .map((m) => `${safe(m.from)}: ${safe(m.content)}`)
        .join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const out = await completeJSON({
    system: SYSTEM,
    messages: [{ role: "user", content: context }],
    schema: Output,
    maxTokens: 1200,
    effort: "low",
  });

  const backup = fallback();
  const messages: GeneratedText[] = senders.map((s, i) => {
    const got = out?.messages?.find((m) => m.senderId === s.id) ?? out?.messages?.[i];
    const text = sanitizeMessage(got?.message);
    if (!text) return backup[i];
    return {
      senderId: s.id,
      message: text,
      tone: (got?.tone || "casual").slice(0, 40),
      purpose: (got?.purpose || body.trigger).slice(0, 80),
    };
  });
  const live = messages.some((m, i) => m.message !== backup[i].message);
  return NextResponse.json({ messages, live });
}
