import { NextRequest, NextResponse } from "next/server";
import { z } from "zod/v4";
import { completeJSON, claudeAvailable, conversationModel } from "@/lib/ai/claude";
import { offlineSummary, SUMMARY_LINES, type SummaryLine } from "@/lib/notes";
import { sanitizeForExternal } from "@/lib/pii";
import { tagUsage, withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A quick summary, mid-conversation, in the voice of whoever you're talking
 * to: what's been established, what's still open, what to think about next.
 * Only what was actually said. Offline, the points made, in their own words.
 */
const Summary = z.object({ points: z.array(z.string()) });

async function handle(req: NextRequest) {
  let body: { personaId?: string; name?: string; role?: string; headline?: string; lines?: SummaryLine[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const lines = (Array.isArray(body.lines) ? body.lines : [])
    .filter((l) => l && typeof l.text === "string" && typeof l.speaker === "string")
    .slice(-SUMMARY_LINES)
    .map((l) => ({ speaker: l.speaker.slice(0, 40), text: sanitizeForExternal(l.text.slice(0, 1200)).safe }));
  if (!lines.some((l) => l.speaker !== "You")) return NextResponse.json({ error: "Nothing to summarise yet" }, { status: 400 });
  if (body.personaId) tagUsage({ persona: body.personaId });
  const fallback = () => NextResponse.json({ live: false, points: offlineSummary(lines) });
  if (!claudeAvailable()) return fallback();

  const name = (body.name ?? "the person you're talking to").slice(0, 80);
  try {
    const r = await completeJSON({
      system: `You are ${name}${body.role ? ` (${body.role.slice(0, 160)})` : ""}, mid-conversation with the user about their idea${body.headline ? ` ("${sanitizeForExternal(body.headline.slice(0, 160)).safe}")` : ""}. They asked for a quick summary so far. In your own voice, talking to them as "you", give 3–5 short points (each at most 20 words): what we've established, what's still open or contested, and the one thing worth thinking about next. Only what was actually said in the conversation; never add facts, numbers or names. No emojis, no markdown.`,
      messages: [{ role: "user", content: `The conversation so far:\n${lines.map((l) => `${l.speaker}: ${l.text}`).join("\n")}` }],
      schema: Summary,
      maxTokens: 500,
      effort: "low",
      thinking: "off",
      model: conversationModel(),
    });
    const points = (r?.points ?? []).map((p) => p.trim()).filter(Boolean).slice(0, 5);
    return points.length ? NextResponse.json({ live: true, points }) : fallback();
  } catch {
    return fallback();
  }
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "chat-summary", () => handle(req));
}
