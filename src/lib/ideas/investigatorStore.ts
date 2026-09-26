import { createIfMissing, db, type Query } from "../auth/db";
import { IdeaStoreError } from "./serverStore";
import { parseInvestigator } from "../investigators";

/**
 * Each person's investigator library, in Postgres: the investigators you
 * created, reusable on any idea. One JSON document per investigator, keyed by
 * the user and its id. Every function takes the signed-in user's id.
 */

export const INVESTIGATOR_KEY = /^[a-z0-9]{6,32}$/;
const MAX_BYTES = 64 * 1024;

let ready: Promise<void> | null = null;

async function table(): Promise<Query> {
  const q = await db();
  ready ??= createIfMissing(
    q,
    `create table if not exists app_investigators (
      user_id integer not null,
      inv_id text not null,
      data jsonb not null,
      updated_at timestamptz not null default now(),
      primary key (user_id, inv_id)
    )`,
  ).then(
    () => undefined,
    (err) => {
      ready = null;
      throw err;
    },
  );
  await ready;
  return q;
}

function checkId(id: unknown): string {
  if (typeof id !== "string" || !INVESTIGATOR_KEY.test(id)) throw new IdeaStoreError("That's not a valid investigator id.", 400);
  return id;
}

const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

export async function loadInvestigators(userId: number): Promise<Record<string, unknown>> {
  const q = await table();
  const rows = await q("select inv_id, data from app_investigators where user_id = $1", [userId]);
  return Object.fromEntries(rows.map((r) => [String(r.inv_id), parse(r.data)]));
}

export async function saveInvestigator(userId: number, id: unknown, data: unknown): Promise<void> {
  const invId = checkId(id);
  // Stored only as a clean spec: the same schema the conversation uses.
  const spec = parseInvestigator(data);
  if (!spec || spec.id !== invId) throw new IdeaStoreError("That isn't a valid investigator.", 400);
  const json = JSON.stringify(spec);
  if (Buffer.byteLength(json) > MAX_BYTES) throw new IdeaStoreError("This investigator is too large to save.", 413);
  const q = await table();
  await q(
    `insert into app_investigators (user_id, inv_id, data, updated_at) values ($1, $2, $3::jsonb, now())
     on conflict (user_id, inv_id) do update set data = excluded.data, updated_at = now()`,
    [userId, invId, json],
  );
}

export async function deleteInvestigator(userId: number, id: unknown): Promise<void> {
  const q = await table();
  await q("delete from app_investigators where user_id = $1 and inv_id = $2", [userId, checkId(id)]);
}
