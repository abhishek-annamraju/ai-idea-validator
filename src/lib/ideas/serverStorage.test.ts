import { describe, expect, it } from "vitest";
import { serverStorage } from "./serverStorage";

/** A tiny fake /api/ideas, plus manual timers, to watch exactly what gets sent. */
function fakeServer(initial: { ideas: Record<string, unknown>; order: string[] } = { ideas: {}, order: [] }) {
  const db = { ideas: { ...initial.ideas } as Record<string, unknown>, order: [...initial.order] };
  const calls: string[] = [];
  let failNext = 0;
  let getStatus = 200;
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (method === "GET") return getStatus === 200 ? ok(db) : ok({ error: "down" }, getStatus);
    if (failNext > 0) {
      failNext--;
      return ok({ error: "Database hiccup" }, 503);
    }
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === "/api/ideas/order") db.order = body.order;
    else if (url === "/api/ideas/import") {
      let added = 0;
      for (const [id, v] of Object.entries(body.ideas)) if (!(id in db.ideas)) (db.ideas[id] = v), added++, db.order.push(id);
      return ok({ added, skipped: Object.keys(body.ideas).length - added });
    } else {
      const id = decodeURIComponent(url.split("/").pop()!);
      if (method === "PUT") db.ideas[id] = body;
      else delete db.ideas[id];
    }
    return ok({ ok: true });
  }) as typeof fetch;

  const timers: { fn: () => void; ms: number }[] = [];
  const run = async () => {
    while (timers.length) {
      timers.shift()!.fn();
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
    }
  };
  return {
    db,
    calls,
    fetchImpl,
    failTimes: (n: number) => (failNext = n),
    getFails: (s: number) => (getStatus = s),
    timers: { setTimer: (fn: () => void, ms: number) => (timers.push({ fn, ms }), timers.length), clearTimer: () => undefined },
    run,
  };
}

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(seed));
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const idea = (id: string, v = 1) => ({ id, v, updatedAt: v });

describe("saving ideas to your account", () => {
  it("loads, then saves only what changed: new/edited ideas, deletions and the order", async () => {
    const srv = fakeServer({ ideas: { a: idea("a"), b: idea("b") }, order: ["a", "b"] });
    const sync = serverStorage({ legacyKey: "k", username: "maya", fetchImpl: srv.fetchImpl, local: memoryStorage(), ...srv.timers });
    const loaded = await sync.storage.getItem("k");
    expect(loaded?.state.order).toEqual(["a", "b"]);

    const ideas = { ...loaded!.state.ideas };
    // First pass after load: nothing changed, nothing sent.
    sync.storage.setItem("k", { state: { ideas, order: ["a", "b"] }, version: 0 });
    await srv.run();
    expect(srv.calls.filter((c) => !c.startsWith("GET"))).toEqual([]);

    // Edit a, add c, delete b, reorder.
    const next = { a: idea("a", 2), c: idea("c") };
    sync.storage.setItem("k", { state: { ideas: next, order: ["c", "a"] }, version: 0 });
    // A burst of further edits to the same idea is one save.
    sync.storage.setItem("k", { state: { ideas: { ...next, a: idea("a", 3) }, order: ["c", "a"] }, version: 0 });
    await srv.run();
    expect(srv.calls.filter((c) => !c.startsWith("GET")).sort()).toEqual(["DELETE /api/ideas/b", "PUT /api/ideas/a", "PUT /api/ideas/c", "PUT /api/ideas/order"].sort());
    expect(srv.db.ideas).toEqual({ a: idea("a", 3), c: idea("c") });
    expect(srv.db.order).toEqual(["c", "a"]);
    expect(sync.hasPending()).toBe(false);
    expect(sync.status().state).toBe("idle");
  });

  it("never saves anything if your ideas couldn't be loaded", async () => {
    const srv = fakeServer({ ideas: { a: idea("a") }, order: ["a"] });
    srv.getFails(500);
    const sync = serverStorage({ legacyKey: "k", username: "maya", fetchImpl: srv.fetchImpl, local: memoryStorage(), ...srv.timers });
    let settled = false;
    const pending = Promise.resolve(sync.storage.getItem("k")).finally(() => (settled = true));
    pending.catch(() => undefined);
    for (let i = 0; i < 20 && !settled; i++) {
      await new Promise((r) => setImmediate(r));
      await srv.run(); // the retries
    }
    await expect(pending).rejects.toThrow(/Couldn't load/);
    sync.storage.setItem("k", { state: { ideas: {}, order: [] }, version: 0 });
    await srv.run();
    expect(srv.calls.every((c) => c.startsWith("GET"))).toBe(true);
    expect(srv.db.ideas).toEqual({ a: idea("a") });
  });

  it("retries a failed save and says so meanwhile", async () => {
    const srv = fakeServer();
    const sync = serverStorage({ legacyKey: "k", username: "maya", fetchImpl: srv.fetchImpl, local: memoryStorage(), ...srv.timers });
    await sync.storage.getItem("k");
    const seen: string[] = [];
    sync.subscribe((s) => seen.push(s.state));
    srv.failTimes(1);
    sync.storage.setItem("k", { state: { ideas: { a: idea("a") }, order: ["a"] }, version: 0 });
    await srv.run();
    expect(seen).toContain("error");
    expect(srv.db.ideas).toEqual({ a: idea("a") });
    expect(sync.status().state).toBe("idle");
  });

  it("moves ideas this browser still holds into your account, once, and clears them from the browser", async () => {
    const local = memoryStorage({
      k: JSON.stringify({ state: { ideas: { old1: idea("old1") }, order: ["old1"] }, version: 0 }),
      "k:u:maya": JSON.stringify({ state: { ideas: { mine: idea("mine"), a: idea("a", 9) }, order: ["mine", "a"] }, version: 0 }),
      "k:u:kai": JSON.stringify({ state: { ideas: { kais: idea("kais") }, order: ["kais"] }, version: 0 }),
    });
    const srv = fakeServer({ ideas: { a: idea("a") }, order: ["a"] });
    const sync = serverStorage({ legacyKey: "k", username: "maya", fetchImpl: srv.fetchImpl, local, ...srv.timers });
    const seen: number[] = [];
    sync.subscribe((s) => s.moved && seen.push(s.moved));
    const loaded = await sync.storage.getItem("k");
    expect(Object.keys(loaded!.state.ideas).sort()).toEqual(["a", "mine", "old1"]);
    expect((srv.db.ideas.a as { v: number }).v).toBe(1); // the account's copy wins
    expect(seen).toEqual([2]);
    expect(local.getItem("k")).toBeNull();
    expect(local.getItem("k:u:maya")).toBeNull();
    expect(local.getItem("k:u:kai")).not.toBeNull(); // someone else's: untouched
  });

  it("doesn't take pre-login ideas another person already claimed on this browser", async () => {
    const local = memoryStorage({ k: JSON.stringify({ state: { ideas: { x: idea("x") }, order: ["x"] } }), "k:claimed-by": "kai" });
    const srv = fakeServer();
    const sync = serverStorage({ legacyKey: "k", username: "maya", fetchImpl: srv.fetchImpl, local, ...srv.timers });
    const loaded = await sync.storage.getItem("k");
    expect(loaded!.state.ideas).toEqual({});
    expect(local.getItem("k")).not.toBeNull();
  });
});
