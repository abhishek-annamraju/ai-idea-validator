/**
 * Where the accounts database is. Connecting Neon to a Vercel project adds a
 * set of variables (DATABASE_URL, POSTGRES_URL, POSTGRES_URL_NON_POOLING,
 * POSTGRES_PRISMA_URL…); whichever of them holds a Postgres URL is used, so
 * nothing needs copying by hand. No Node imports: the middleware uses this too.
 */

export const DATABASE_URL_VARS = [
  "DATABASE_URL",
  "POSTGRES_URL",
  "POSTGRES_URL_NON_POOLING",
  "POSTGRES_PRISMA_URL",
  "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL_NO_SSL",
] as const;

/** The first configured Postgres connection string, and which variable it came from. */
export function databaseConfig(env: Record<string, string | undefined> = process.env): { url: string; from: string } | null {
  for (const name of DATABASE_URL_VARS) {
    const raw = env[name]?.trim().replace(/^["']|["']$/g, "");
    if (!raw || !/^postgres(ql)?:\/\//i.test(raw)) continue;
    return { url: withoutPrismaFlags(raw), from: name };
  }
  return null;
}

/** Prisma's pooler flags mean nothing to the Neon driver (or pg); drop them, keep everything else. */
function withoutPrismaFlags(raw: string): string {
  const q = raw.indexOf("?");
  if (q === -1) return raw;
  const params = new URLSearchParams(raw.slice(q + 1));
  params.delete("pgbouncer");
  params.delete("connect_timeout");
  const rest = params.toString();
  return rest ? `${raw.slice(0, q)}?${rest}` : raw.slice(0, q);
}

export function databaseUrl(env?: Record<string, string | undefined>): string | null {
  return databaseConfig(env)?.url ?? null;
}
