import type { PersistStorage, StorageValue } from "zustand/middleware";

/**
 * The idea store's storage when you're logged in: your account in Neon,
 * through /api/ideas. It loads everything once, then saves only what changed:
 * each changed idea (debounced, so a burst of research updates is one save),
 * deleted ideas, and the order. Failed saves are retried; if loading failed,
 * nothing is ever saved (so an empty screen can't overwrite your ideas).
 * The first time on a browser that still has ideas saved locally (from before
 * accounts), they're moved into your account and removed from the browser.
 */

export interface Persisted {
  ideas: Record<string, unknown>;
  order: string[];
  /** Your investigator library (reused across ideas). */
  investigators?: Record<string, unknown>;
}

/** Investigators travel through the same save queue as ideas, under their own keys and routes. */
const INV = "inv:";
const urlFor = (key: string) =>
  key.startsWith(INV) ? `/api/investigators/${encodeURIComponent(key.slice(INV.length))}` : `/api/ideas/${encodeURIComponent(key)}`;

export type SaveState = "idle" | "saving" | "error";

export interface SaveStatus {
  state: SaveState;
  /** Why the last save failed, in words. */
  error?: string;
  /** Your login ran out: saving resumes after logging in again. */
  relogin?: boolean;
  /** Ideas moved from this browser into your account on load. */
  moved?: number;
}

const DEBOUNCE_MS = 800;
const MAX_WAIT_MS = 3000;
const BACKOFF_MS = [2000, 5000, 10000, 20000, 30000];

type Fetch = typeof fetch;

export interface ServerStorageOptions {
  /** The browser storage key the ideas used to live under (to move them across). */
  legacyKey: string;
  username: string;
  fetchImpl?: Fetch;
  local?: Storage | null;
  /** Timers (tests pass fake ones). */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

export function serverStorage(opts: ServerStorageOptions) {
  const f: Fetch = opts.fetchImpl ?? ((...a) => fetch(...a));
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const local = opts.local === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : opts.local;

  let loaded = false;
  /** What the server has, per idea (JSON), as far as we know. */
  const sent = new Map<string, string>();
  let sentOrder = "[]";
  /** The latest state, by object identity, so unchanged ideas aren't re-serialised. */
  const seen = new Map<string, unknown>();
  const latest = new Map<string, string>();
  const pending = new Map<string, "put" | "delete">();
  let pendingOrder: string | null = null;
  let timer: unknown = null;
  let firstPendingAt = 0;
  let retry = 0;
  let flushing = false;

  let status: SaveStatus = { state: "idle" };
  const listeners = new Set<(s: SaveStatus) => void>();
  const setStatus = (s: SaveStatus) => {
    status = s;
    listeners.forEach((l) => l(s));
  };

  const json = { "content-type": "application/json" };

  async function getJson(url: string): Promise<Response> {
    let last: unknown;
    for (const wait of [0, 600, 1500]) {
      if (wait) await new Promise((r) => setTimer(r as () => void, wait));
      try {
        const res = await f(url, { cache: "no-store" });
        if (res.ok || res.status === 401 || res.status === 403) return res;
        last = new Error(res.status === 503 ? "the database isn't reachable right now." : `the server answered ${res.status}.`);
      } catch (err) {
        last = err;
      }
    }
    const why = last instanceof Error && !(last instanceof TypeError) ? last.message : "you seem to be offline.";
    throw new Error(`Couldn't load your ideas: ${why}`);
  }

  /** Ideas this browser saved before they lived in Neon (yours, or the unclaimed pre-login ones). */
  function localIdeas(): { keys: string[]; ideas: Record<string, unknown>; order: string[] } {
    const out = { keys: [] as string[], ideas: {} as Record<string, unknown>, order: [] as string[] };
    if (!local) return out;
    const claimKey = `${opts.legacyKey}:claimed-by`;
    const candidates = [`${opts.legacyKey}:u:${opts.username}`];
    const claimedBy = local.getItem(claimKey);
    if (!claimedBy || claimedBy === opts.username) candidates.push(opts.legacyKey);
    for (const key of candidates) {
      try {
        const raw = local.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as { state?: Persisted };
        const ideas = parsed?.state?.ideas ?? {};
        if (Object.keys(ideas).length) {
          out.keys.push(key);
          for (const [id, idea] of Object.entries(ideas)) out.ideas[id] ??= idea;
          for (const id of parsed.state?.order ?? []) if (!out.order.includes(id)) out.order.push(id);
        } else {
          out.keys.push(key); // empty: just tidy it away
        }
      } catch {
        /* unreadable: leave it */
      }
    }
    return out;
  }

  async function load(): Promise<Persisted> {
    const res = await getJson("/api/ideas");
    if (!res.ok) throw new Error(res.status === 401 ? "Please log in again." : `Couldn't load your ideas (${res.status}).`);
    let data = (await res.json()) as Persisted;

    // Move what this browser still holds into the account, once.
    const moving = localIdeas();
    let moved = 0;
    if (Object.keys(moving.ideas).length) {
      const r = await f("/api/ideas/import", { method: "POST", headers: json, body: JSON.stringify({ ideas: moving.ideas, order: moving.order }) });
      if (r.ok) {
        moved = ((await r.json()) as { added?: number }).added ?? 0;
        moving.keys.forEach((k) => local?.removeItem(k));
        local?.removeItem(`${opts.legacyKey}:claimed-by`);
        const again = await getJson("/api/ideas");
        if (again.ok) data = (await again.json()) as Persisted;
      }
    } else {
      moving.keys.forEach((k) => local?.removeItem(k));
    }

    for (const [id, idea] of Object.entries(data.ideas)) {
      const j = JSON.stringify(idea);
      sent.set(id, j);
      latest.set(id, j);
    }
    // Your investigator library (if it can't load, your ideas still do; nothing of it is deleted).
    const inv = await f("/api/investigators", { cache: "no-store" }).catch(() => null);
    const investigators = inv?.ok ? (((await inv.json().catch(() => ({}))) as { investigators?: Record<string, unknown> }).investigators ?? {}) : {};
    for (const [id, spec] of Object.entries(investigators)) {
      const j = JSON.stringify(spec);
      sent.set(INV + id, j);
      latest.set(INV + id, j);
    }
    data = { ...data, investigators };
    sentOrder = JSON.stringify(data.order);
    loaded = true;
    if (moved) setStatus({ state: "idle", moved });
    return data;
  }

  function schedule() {
    if (!pending.size && pendingOrder === null) return;
    if (!firstPendingAt) firstPendingAt = Date.now();
    if (timer) clearTimer(timer);
    const wait = Math.max(0, Math.min(DEBOUNCE_MS, firstPendingAt + MAX_WAIT_MS - Date.now()));
    timer = setTimer(() => void flush(), wait);
  }

  async function flush(): Promise<void> {
    timer = null;
    if (flushing) return schedule();
    flushing = true;
    firstPendingAt = 0;
    setStatus({ state: "saving" });
    let failure: { error: string; relogin?: boolean } | null = null;
    try {
      for (const [id, op] of [...pending]) {
        const body = op === "put" ? latest.get(id) : undefined;
        if (op === "put" && body === undefined) {
          pending.delete(id);
          continue;
        }
        const res = await f(urlFor(id), op === "put" ? { method: "PUT", headers: json, body } : { method: "DELETE" }).catch(
          () => null,
        );
        if (!res || !res.ok) {
          const data = res ? ((await res.json().catch(() => ({}))) as { error?: string; relogin?: boolean }) : {};
          failure = { error: data.error ?? (res ? `Couldn't save (${res.status}).` : "You seem to be offline."), relogin: data.relogin || res?.status === 401 };
          // Too big to ever save: stop retrying this one and say so.
          if (res?.status === 413 || res?.status === 400) pending.delete(id);
          else break;
          continue;
        }
        // Only mark it saved if nothing newer arrived meanwhile.
        if (pending.get(id) === op && (op === "delete" || latest.get(id) === body)) pending.delete(id);
        if (op === "put") sent.set(id, body!);
        else sent.delete(id);
      }
      if (!failure && pendingOrder !== null) {
        const order = pendingOrder;
        const res = await f("/api/ideas/order", { method: "PUT", headers: json, body: JSON.stringify({ order: JSON.parse(order) }) }).catch(() => null);
        if (res?.ok) {
          sentOrder = order;
          if (pendingOrder === order) pendingOrder = null;
        } else failure = { error: res ? `Couldn't save the order (${res.status}).` : "You seem to be offline.", relogin: res?.status === 401 };
      }
    } finally {
      flushing = false;
    }
    if (failure) {
      setStatus({ state: "error", ...failure });
      if (!failure.relogin) {
        const wait = BACKOFF_MS[Math.min(retry++, BACKOFF_MS.length - 1)];
        timer = setTimer(() => void flush(), wait);
      }
      return;
    }
    retry = 0;
    if (pending.size || pendingOrder !== null) return schedule();
    setStatus({ state: "idle" });
  }

  const storage: PersistStorage<Persisted> = {
    // (Only ever created in the browser: see ideaSync in store.ts.)
    async getItem() {
      const state = await load();
      return { state, version: 0 };
    },
    setItem(_name, value: StorageValue<Persisted>) {
      if (!loaded) return; // never save over ideas we couldn't load
      const { ideas: ideaMap, order } = value.state;
      // One map for the queue: ideas by id, investigators as "inv:<id>".
      const ideas: Record<string, unknown> = { ...ideaMap };
      for (const [id, spec] of Object.entries(value.state.investigators ?? {})) ideas[INV + id] = spec;
      for (const [id, idea] of Object.entries(ideas)) {
        if (seen.get(id) === idea) continue; // same object: unchanged
        seen.set(id, idea);
        const j = JSON.stringify(idea);
        latest.set(id, j);
        if (sent.get(id) !== j) pending.set(id, "put");
        else if (pending.get(id) === "put") pending.delete(id);
      }
      for (const id of [...sent.keys(), ...pending.keys()]) {
        if (!(id in ideas)) {
          seen.delete(id);
          latest.delete(id);
          if (sent.has(id)) pending.set(id, "delete");
          else pending.delete(id);
        }
      }
      const o = JSON.stringify(order);
      pendingOrder = o !== sentOrder ? o : null;
      schedule();
    },
    removeItem() {
      /* ideas are only ever deleted one by one */
    },
  };

  return {
    storage,
    status: () => status,
    subscribe(l: (s: SaveStatus) => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    /** Unsaved changes are waiting (for the "leave page?" warning). */
    hasPending: () => pending.size > 0 || pendingOrder !== null,
    /** Save now (e.g. when the page is being hidden). */
    flushNow: () => (pending.size || pendingOrder !== null ? flush() : Promise.resolve()),
  };
}
