import { createIfMissing, db, type Query } from "../auth/db";

/**
 * Each person's ideas, in Postgres (Neon). An idea is stored whole (its
 * conversations, research, experiments and phone texts included) as one JSON
 * document, keyed by the user and the idea's id; the order of the list is kept
 * separately. Every function takes the signed-in user's id: nothing here can
 * reach another person's ideas.
 */

export const IDEA_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
/** One idea's JSON, at most (a very long investigation is still well under this). */
export const MAX_IDEA_BYTES = 3 * 1024 * 1024;

export class IdeaStoreError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

let ready: Promise<void> | null = null;

async function tables(): Promise<Query> {
  const q = await db();
  ready ??= createIfMissing(
    q,
    `create table if not exists app_ideas (
      user_id integer not null,
      idea_id text not null,
      data jsonb not null,
      updated_at timestamptz not null default now(),
      primary key (user_id, idea_id)
    )`,
  )
    .then(() =>
      createIfMissing(
        q,
        `create table if not exists app_idea_order (
        user_id integer primary key,
        idea_order jsonb not null default '[]',
        updated_at timestamptz not null default now()
      )`,
      ),
    )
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

/** For tests: forget that the tables were created. */
export function resetIdeaTablesForTests() {
  ready = null;
}

function checkId(id: unknown): string {
  if (typeof id !== "string" || !IDEA_ID.test(id)) throw new IdeaStoreError("That's not a valid idea id.", 400);
  return id;
}

function checkIdea(id: string, data: unknown): string {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new IdeaStoreError("An idea must be a JSON object.", 400);
  if ((data as { id?: unknown }).id !== id) throw new IdeaStoreError("The idea's id doesn't match.", 400);
  const json = JSON.stringify(data);
  if (Buffer.byteLength(json) > MAX_IDEA_BYTES) throw new IdeaStoreError("This idea has grown too large to save (over 3 MB).", 413);
  return json;
}

function cleanOrder(order: unknown): string[] {
  return Array.isArray(order) ? [...new Set(order.filter((x): x is string => typeof x === "string" && IDEA_ID.test(x)))] : [];
}

const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

export async function loadIdeas(userId: number): Promise<{ ideas: Record<string, unknown>; order: string[] }> {
  const q = await tables();
  const rows = await q("select idea_id, data from app_ideas where user_id = $1", [userId]);
  const [o] = await q("select idea_order from app_idea_order where user_id = $1", [userId]);
  const ideas = Object.fromEntries(rows.map((r) => [String(r.idea_id), parse(r.data)]));
  // The saved order, then anything it's missing (newest first by the idea's own timestamps).
  const saved = cleanOrder(o ? parse(o.idea_order) : []).filter((id) => id in ideas);
  const rest = Object.keys(ideas)
    .filter((id) => !saved.includes(id))
    .sort((a, b) => Number((ideas[b] as { updatedAt?: number }).updatedAt ?? 0) - Number((ideas[a] as { updatedAt?: number }).updatedAt ?? 0));
  return { ideas, order: [...saved, ...rest] };
}

export async function saveIdea(userId: number, id: unknown, data: unknown): Promise<void> {
  const ideaId = checkId(id);
  const json = checkIdea(ideaId, data);
  const q = await tables();
  await q(
    `insert into app_ideas (user_id, idea_id, data, updated_at) values ($1, $2, $3::jsonb, now())
     on conflict (user_id, idea_id) do update set data = excluded.data, updated_at = now()`,
    [userId, ideaId, json],
  );
}

export async function deleteIdea(userId: number, id: unknown): Promise<void> {
  const q = await tables();
  await q("delete from app_ideas where user_id = $1 and idea_id = $2", [userId, checkId(id)]);
}

export async function saveOrder(userId: number, order: unknown): Promise<void> {
  const q = await tables();
  await q(
    `insert into app_idea_order (user_id, idea_order, updated_at) values ($1, $2::jsonb, now())
     on conflict (user_id) do update set idea_order = excluded.idea_order, updated_at = now()`,
    [userId, JSON.stringify(cleanOrder(order))],
  );
}

/**
 * Bring ideas in from elsewhere (this browser's old storage, a backup): adds
 * the ones not already saved, never overwrites, and puts them after the
 * current list. Returns how many were added.
 */
export async function importIdeas(userId: number, ideas: unknown, order: unknown): Promise<{ added: number; skipped: number }> {
  if (!ideas || typeof ideas !== "object" || Array.isArray(ideas)) throw new IdeaStoreError("Expected an object of ideas.", 400);
  const q = await tables();
  const before = await loadIdeas(userId);
  const addedIds: string[] = [];
  let skipped = 0;
  for (const [id, data] of Object.entries(ideas as Record<string, unknown>)) {
    let json: string;
    try {
      json = checkIdea(checkId(id), data);
    } catch {
      skipped++;
      continue;
    }
    const rows = await q(
      `insert into app_ideas (user_id, idea_id, data, updated_at) values ($1, $2, $3::jsonb, now())
       on conflict (user_id, idea_id) do nothing returning idea_id`,
      [userId, id, json],
    );
    if (rows.length) addedIds.push(id);
    else skipped++;
  }
  if (addedIds.length) {
    // What was already here keeps its place; the newcomers follow, in their own order.
    const hinted = cleanOrder(order).filter((id) => addedIds.includes(id));
    await saveOrder(userId, [...before.order, ...hinted, ...addedIds.filter((id) => !hinted.includes(id))]);
  }
  const added = addedIds.length;
  return { added, skipped };
}
