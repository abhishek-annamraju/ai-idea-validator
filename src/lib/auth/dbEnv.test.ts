import { describe, expect, it } from "vitest";
import { databaseConfig, databaseUrl } from "./dbEnv";

describe("finding the Neon database", () => {
  it("uses whichever of Neon's variables holds a Postgres URL, in order", () => {
    expect(databaseConfig({ POSTGRES_URL_NON_POOLING: "postgres://u:p@ep-x.neon.tech/db?sslmode=require" })).toEqual({
      url: "postgres://u:p@ep-x.neon.tech/db?sslmode=require",
      from: "POSTGRES_URL_NON_POOLING",
    });
    expect(databaseConfig({ POSTGRES_URL: "postgresql://a@h/db", DATABASE_URL: "postgres://b@h/db" })?.from).toBe("DATABASE_URL");
  });

  it("skips values that aren't connection strings (passwords, blanks)", () => {
    expect(databaseUrl({ DATABASE_URL: "", POSTGRES_URL: "hunter2", POSTGRES_PRISMA_URL: "postgres://u@h/db" })).toBe("postgres://u@h/db");
    expect(databaseUrl({ PGPASSWORD: "x", POSTGRES_PASSWORD: "y" })).toBeNull();
    expect(databaseUrl({})).toBeNull();
  });

  it("drops Prisma's pooler flags and stray quotes", () => {
    expect(databaseUrl({ POSTGRES_PRISMA_URL: "postgres://u@h/db?pgbouncer=true&connect_timeout=15&sslmode=require" })).toBe("postgres://u@h/db?sslmode=require");
    expect(databaseUrl({ POSTGRES_PRISMA_URL: "postgres://u@h/db?sslmode=require&pgbouncer=true" })).toBe("postgres://u@h/db?sslmode=require");
    expect(databaseUrl({ DATABASE_URL: '"postgres://u@h/db"' })).toBe("postgres://u@h/db");
  });
});
