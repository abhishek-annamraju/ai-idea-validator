import { neon } from "@neondatabase/serverless";
import { databaseUrl } from "./dbEnv";

export { databaseUrl };

/**
 * The accounts database: Vercel Postgres (Neon). On Vercel, connecting a Neon
 * database sets DATABASE_URL, POSTGRES_URL etc. automatically (see dbEnv.ts); queries go over
 * Neon's HTTP driver. A plain local Postgres (localhost) uses `pg` instead, for
 * development and tests.
 */

export type Row = Record<string, unknown>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

let query: Query | null = null;

async function connect(url: string): Promise<Query> {
  if (/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)) {
    const mod = "pg";
    const { Pool } = (await import(/* webpackIgnore: true */ mod)) as typeof import("pg");
    const pool = new Pool({ connectionString: url, max: 3 });
    return async (text, params) => (await pool.query(text, params as unknown[])).rows as Row[];
  }
  // Each query is an HTTP request: never let Next.js (or Vercel's data cache) serve a stored answer.
  const sql = neon(url, { fetchOptions: { cache: "no-store" } });
  return async (text, params) => (await sql.query(text, params ?? [])) as Row[];
}

let schema: Promise<void> | null = null;

/** The query function, with the schema in place (created on first use). */
export async function db(): Promise<Query> {
  const url = databaseUrl();
  if (!url) throw new Error("No database configured (connect Neon in Vercel, or set DATABASE_URL).");
  query ??= await connect(url);
  const q = query;
  schema ??= q(`
    create table if not exists app_users (
      id serial primary key,
      username text not null unique,
      password_hash text not null,
      role text not null default 'member' check (role in ('admin', 'member')),
      token_version integer not null default 1,
      failed_attempts integer not null default 0,
      locked_until timestamptz,
      created_at timestamptz not null default now(),
      last_login_at timestamptz
    )`).then(
    () => undefined,
    (err) => {
      schema = null; // try again next time
      throw err;
    },
  );
  await schema;
  return q;
}

/** For tests: use this query function (and reset the schema check). */
export function useQueryForTests(q: Query | null) {
  query = q;
  schema = null;
}
