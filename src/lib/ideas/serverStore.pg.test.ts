import { afterAll, beforeEach, describe, expect, it } from "vitest";

/** Ideas in Postgres, per user (skipped when no Postgres is reachable). */
const URL = process.env.TEST_DATABASE_URL ?? "postgres://ei:ei-local-test@localhost:5432/ei_test";

let pool: import("pg").Pool | null = null;
let reachable = false;
try {
  const { Pool } = await import("pg");
  pool = new Pool({ connectionString: URL, max: 2, connectionTimeoutMillis: 1500 });
  await pool.query("select 1");
  reachable = true;
} catch {
  reachable = false;
}

(reachable ? describe : describe.skip)("ideas in Postgres", async () => {
  const { useQueryForTests } = await import("../auth/db");
  const store = await import("./serverStore");
  const idea = (id: string, extra: Record<string, unknown> = {}) => ({ id, updatedAt: Date.now(), structure: { headline: `Idea ${id}` }, ...extra });

  beforeEach(async () => {
    process.env.DATABASE_URL = URL;
    await pool!.query("drop table if exists app_ideas");
    await pool!.query("drop table if exists app_idea_order");
    store.resetIdeaTablesForTests();
    useQueryForTests(async (text, params) => (await pool!.query(text, params as unknown[])).rows);
  });
  afterAll(async () => {
    await pool!.query("drop table if exists app_ideas");
    await pool!.query("drop table if exists app_idea_order");
    await pool!.end();
  });

  it("saves, loads, updates and deletes a person's ideas, in their order", async () => {
    await store.saveIdea(1, "a", idea("a", { conversations: [{ id: "c1", messages: ["hi"] }] }));
    await store.saveIdea(1, "b", idea("b"));
    await store.saveOrder(1, ["b", "a"]);
    let got = await store.loadIdeas(1);
    expect(got.order).toEqual(["b", "a"]);
    expect((got.ideas.a as { conversations: unknown[] }).conversations).toHaveLength(1);

    await store.saveIdea(1, "a", idea("a", { structure: { headline: "Renamed" } }));
    got = await store.loadIdeas(1);
    expect((got.ideas.a as { structure: { headline: string } }).structure.headline).toBe("Renamed");

    await store.deleteIdea(1, "b");
    got = await store.loadIdeas(1);
    expect(Object.keys(got.ideas)).toEqual(["a"]);
    expect(got.order).toEqual(["a"]);
  });

  it("keeps each person's ideas apart", async () => {
    await store.saveIdea(1, "same-id", idea("same-id", { mine: "one" }));
    await store.saveIdea(2, "same-id", idea("same-id", { mine: "two" }));
    await store.deleteIdea(2, "same-id");
    expect(((await store.loadIdeas(1)).ideas["same-id"] as { mine: string }).mine).toBe("one");
    expect((await store.loadIdeas(2)).ideas).toEqual({});
  });

  it("rejects bad ids, mismatched ids and oversized ideas", async () => {
    await expect(store.saveIdea(1, "../etc", idea("../etc"))).rejects.toMatchObject({ status: 400 });
    await expect(store.saveIdea(1, "a", idea("b"))).rejects.toMatchObject({ status: 400 });
    await expect(store.saveIdea(1, "big", idea("big", { blob: "x".repeat(store.MAX_IDEA_BYTES) }))).rejects.toMatchObject({ status: 413 });
  });

  it("imports without overwriting, and puts newcomers after what's there", async () => {
    await store.saveIdea(1, "kept", idea("kept", { v: "server" }));
    await store.saveOrder(1, ["kept"]);
    const r = await store.importIdeas(1, { kept: idea("kept", { v: "browser" }), n1: idea("n1"), n2: idea("n2"), "bad id!": idea("bad id!") }, ["n2", "n1", "kept"]);
    expect(r).toEqual({ added: 2, skipped: 2 });
    const got = await store.loadIdeas(1);
    expect((got.ideas.kept as { v: string }).v).toBe("server");
    expect(got.order).toEqual(["kept", "n2", "n1"]);
  });
});
