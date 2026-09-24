import { NextRequest, NextResponse } from "next/server";
import { claudeAvailable, completeText } from "@/lib/ai/claude";
import { sanitizeForExternal } from "@/lib/pii";
import { withUsage } from "@/lib/usage/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Nex's nudge: one short, in-character line suggesting who to talk to next.
 * The *choice* of who is made deterministically by the recommender; Claude
 * only phrases why, grounded in the idea and what's happened so far. Falls
 * back to the recommender's own wording whenever Claude isn't available.
 */

interface NexRequest {
  headline?: string;
  pitch?: string;
  next?: { name?: string; role?: string };
  uncertainty?: string;
  reason?: string;
  conversations?: number;
  lastAfter?: string;
}

const SYSTEM = `You are Nex — the curious, playful investigator mascot of an app that helps people investigate their ideas (never "validate" them). You speak directly to the user as "you".

Write ONE short nudge — at most 2 sentences and under 40 words — suggesting who they should talk to next and why, grounded in the biggest open uncertainty and what has happened so far. Warm, witty, a little cheeky, with one fitting emoji.

Rules: never claim anything is proven; never invent facts, numbers or companies; never tell them to build or not build. Output only the nudge itself — no quotes, no preamble.`;

async function handle(req: NextRequest) {
  let body: NexRequest;
  try {
    body = (await req.json()) as NexRequest;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const fallback = (body.reason || "").trim();
  const nextName = (body.next?.name || "").trim();
  if (!nextName) return NextResponse.json({ error: "Missing next persona" }, { status: 400 });
  if (!claudeAvailable()) return NextResponse.json({ text: fallback, live: false });

  const safe = (t?: string) => sanitizeForExternal(t || "").safe;
  const context = [
    `The idea: ${safe(body.headline)}`,
    body.pitch && `In the user's words: "${safe(body.pitch)}"`,
    `Conversations so far: ${body.conversations ?? 0}`,
    body.lastAfter && `Where their thinking landed last time: ${safe(body.lastAfter)}`,
    `Biggest open uncertainty: ${safe(body.uncertainty)}`,
    `Suggest talking to: ${nextName}${body.next?.role ? ` — ${body.next.role}` : ""}`,
    fallback && `Why the app picked them: ${fallback}`,
  ]
    .filter(Boolean)
    .join("\n");

  const text = await completeText({
    system: SYSTEM,
    messages: [{ role: "user", content: context }],
    maxTokens: 800,
    effort: "low",
  });
  const clean = text?.trim().replace(/^["“]|["”]$/g, "");
  return NextResponse.json(clean ? { text: clean, live: true } : { text: fallback, live: false });
}

/** Every model call made while handling this request is counted against it (see /admin). */
export function POST(req: NextRequest) {
  return withUsage(req, "nex-suggest", () => handle(req));
}
