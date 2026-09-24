import { describe, expect, it } from "vitest";
import { signSession, verifySession } from "./token";
import { generatePassword, hashPassword, normalizeUsername, passwordProblem, verifyPassword } from "./password";
import { signedInUsername, userScopedStorage } from "./browserStorage";
import { safeNext } from "./next";

const SECRET = "x".repeat(40);

describe("session tokens", () => {
  const claims = { uid: 7, u: "maya", role: "member" as const, v: 1 };

  it("round-trips, and rejects tampering, the wrong secret and expiry", async () => {
    const t = await signSession(claims, SECRET);
    expect(await verifySession(t, SECRET)).toMatchObject(claims);
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...claims, role: "admin", exp: 9e9 })).toString("base64url");
    expect(await verifySession(`${forged}.${sig}`, SECRET)).toBeNull();
    expect(await verifySession(`${body}.${sig}x`, SECRET)).toBeNull();
    expect(await verifySession(t, "y".repeat(40))).toBeNull();
    expect(await verifySession(t, SECRET, Date.now() + 15 * 86400_000)).toBeNull();
    expect(await verifySession(undefined, SECRET)).toBeNull();
    expect(await verifySession("garbage", SECRET)).toBeNull();
  });
});

describe("passwords", () => {
  it("hashes with a salt and verifies only the right password", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(h).not.toContain("correct");
    expect(await hashPassword("correct horse battery")).not.toBe(h);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("correct horse batterY", h)).toBe(false);
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
  });

  it("has sensible rules", () => {
    expect(passwordProblem("short")).toMatch(/at least/);
    expect(passwordProblem("maya-is-great-1", "maya")).toMatch(/username/);
    expect(passwordProblem("a perfectly fine one")).toBeNull();
    expect(normalizeUsername("  Maya.K ")).toBe("maya.k");
    expect(normalizeUsername("ab")).toBeNull();
    expect(normalizeUsername("no spaces")).toBeNull();
    expect(normalizeUsername(42)).toBeNull();
    const g = generatePassword();
    expect(g).toMatch(/^[a-z1-9]{4}-[a-z1-9]{4}-[a-z1-9]{4}-[a-z1-9]{4}$/);
    expect(passwordProblem(g)).toBeNull();
  });
});

describe("keeping each person's ideas apart in the browser", () => {
  function memory(): Storage {
    const m = new Map<string, string>();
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

  it("reads who's signed in from the cookie", () => {
    expect(signedInUsername("a=1; ei_user=maya.k; b=2")).toBe("maya.k");
    expect(signedInUsername("ei_user=<script>")).toBeNull();
    expect(signedInUsername("")).toBeNull();
  });

  it("gives each user their own key; the first to log in adopts pre-login ideas, once", () => {
    const store = memory();
    store.setItem("ideas", "OLD");
    let who: string | null = "maya";
    const s = userScopedStorage(store, () => who);
    expect(s.getItem("ideas")).toBe("OLD");
    s.setItem("ideas", "MAYA");
    expect(store.getItem("ideas:u:maya")).toBe("MAYA");
    who = "kai";
    expect(s.getItem("ideas")).toBeNull(); // not Maya's, and the old ones are already claimed
    s.setItem("ideas", "KAI");
    who = "maya";
    expect(s.getItem("ideas")).toBe("MAYA");
  });

  it("only redirects within the site after login", () => {
    expect(safeNext("/idea/1/research")).toBe("/idea/1/research");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
