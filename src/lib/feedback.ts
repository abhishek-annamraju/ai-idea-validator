import { createIfMissing, db } from "./auth/db";
import { cleanAnswers, type QuickAnswers } from "./feedbackForm";

/**
 * Feedback after each finished discussion: how useful it was (1–5) and
 * anything they want to say, logged with who gave it (their username, or the
 * name a guest gave, and an email if they left one) so the admin can read it.
 */

export interface FeedbackEntry {
  at: string;
  username: string | null;
  guestName: string | null;
  ideaId: string | null;
  ideaTitle: string | null;
  persona: string;
  personaName: string | null;
  sessionId: string | null;
  rating: number;
  comment: string | null;
  /** Optional: where to reach them. */
  email: string | null;
  /** The short form in "Give feedback" (question id → what they picked). */
  answers: QuickAnswers | null;
}

let ready: Promise<void> | null = null;

async function table() {
  const q = await db();
  ready ??= createIfMissing(
    q,
    `create table if not exists app_feedback (
      id bigserial primary key,
      at timestamptz not null default now(),
      user_id integer,
      username text,
      guest_name text,
      idea_id text,
      idea_title text,
      persona text not null,
      persona_name text,
      session_id text,
      rating integer not null check (rating between 1 and 5),
      comment text
    )`,
  )
    .then(() => q("alter table app_feedback add column if not exists email text"))
    .then(() => q("alter table app_feedback add column if not exists answers text"))
    .then(
    () => undefined,
    (err) => {
      ready = null;
      throw err;
    },
  );
  await ready;
  return q;
}

/** A plausible email address (lower-cased), or null. */
export function cleanEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/.test(e) ? e : null;
}

const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, n) : null);

/** What the browser sent, checked: null when it isn't usable. */
export function parseFeedback(body: unknown): Omit<FeedbackEntry, "at" | "username" | "guestName"> | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const rating = Number(b.rating);
  const persona = text(b.persona, 60);
  if (!persona || !Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  // Optional, but if one was given it has to look like an email.
  const email = cleanEmail(b.email);
  if (text(b.email, 300) && !email) return null;
  return {
    persona,
    personaName: text(b.personaName, 80),
    ideaId: text(b.ideaId, 80),
    ideaTitle: text(b.ideaTitle, 160),
    sessionId: text(b.sessionId, 80),
    rating,
    comment: text(b.comment, 2000),
    email,
    answers: cleanAnswers(b.answers),
  };
}

export async function saveFeedback(f: NonNullable<ReturnType<typeof parseFeedback>>, who: { userId?: number; username?: string; guestName?: string | null }) {
  const q = await table();
  await q(
    `insert into app_feedback (user_id, username, guest_name, idea_id, idea_title, persona, persona_name, session_id, rating, comment, email, answers)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [who.userId ?? null, who.username ?? null, who.guestName ?? null, f.ideaId, f.ideaTitle, f.persona, f.personaName, f.sessionId, f.rating, f.comment, f.email, f.answers ? JSON.stringify(f.answers) : null],
  );
}

/** The most recent feedback, newest first. */
export async function listFeedback(limit = 300): Promise<FeedbackEntry[]> {
  const q = await table();
  return (await q("select * from app_feedback order by at desc limit $1", [limit])).map((r) => ({
    at: new Date(r.at as string).toISOString(),
    username: (r.username as string) ?? null,
    guestName: (r.guest_name as string) ?? null,
    ideaId: (r.idea_id as string) ?? null,
    ideaTitle: (r.idea_title as string) ?? null,
    persona: String(r.persona),
    personaName: (r.persona_name as string) ?? null,
    sessionId: (r.session_id as string) ?? null,
    rating: Number(r.rating),
    comment: (r.comment as string) ?? null,
    email: (r.email as string) ?? null,
    answers: typeof r.answers === "string" ? cleanAnswers(safeJson(r.answers)) : null,
  }));
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
