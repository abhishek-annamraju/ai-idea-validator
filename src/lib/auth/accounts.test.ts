import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * The account logic against a real Postgres. Runs when TEST_DATABASE_URL (or a
 * local ei_test database) is reachable; skipped otherwise.
 */
const URL = process.env.TEST_DATABASE_URL ?? "postgres://ei:ei-local-test@localhost:5432/ei_test";

let reachable = false;
let pool: import("pg").Pool | null = null;
try {
  const { Pool } = await import("pg");
  pool = new Pool({ connectionString: URL, max: 2, connectionTimeoutMillis: 1500 });
  await pool.query("select 1");
  reachable = true;
} catch {
  reachable = false;
}

const run = reachable ? describe : describe.skip;

run("accounts (Postgres)", async () => {
  const { useQueryForTests } = await import("./db");
  const accounts = await import("./accounts");

  beforeAll(() => {
    process.env.DATABASE_URL = URL;
    useQueryForTests(async (text, params) => (await pool!.query(text, params as unknown[])).rows);
  });
  beforeEach(async () => {
    await pool!.query("drop table if exists app_users");
    useQueryForTests(async (text, params) => (await pool!.query(text, params as unknown[])).rows);
    process.env.ADMIN_USERNAME = "Founder";
    process.env.ADMIN_PASSWORD = "a-long-admin-secret";
  });
  afterAll(async () => {
    await pool!.query("drop table if exists app_users");
    await pool!.end();
  });

  it("creates the admin from the environment on first login", async () => {
    const ok = await accounts.login("founder", "a-long-admin-secret");
    expect(ok.ok && ok.user.role).toBe("admin");
    const [{ password_hash }] = (await pool!.query("select password_hash from app_users where username = 'founder'")).rows;
    expect(password_hash).toMatch(/^scrypt\$/);
    expect((await accounts.login("founder", "wrong-password-1")).ok).toBe(false);
  });

  it("keeps working when ADMIN_PASSWORD is changed after the first try (no lock-out trap)", async () => {
    process.env.ADMIN_PASSWORD = "the-first-value-1";
    expect((await accounts.login("founder", "the-first-value-1")).ok).toBe(true);
    process.env.ADMIN_PASSWORD = "a-newer-value-22";
    const now = await accounts.login("founder", "a-newer-value-22");
    expect(now.ok).toBe(true);
    // The old one no longer works, and older sessions ended with it.
    expect((await accounts.login("founder", "the-first-value-1")).ok).toBe(false);
    expect(now.ok && now.user.tokenVersion).toBe(2);
  });

  it("two logins at once after the setting changed don't leave one of them logged out", async () => {
    process.env.ADMIN_PASSWORD = "the-first-value-1";
    await accounts.login("founder", "the-first-value-1");
    process.env.ADMIN_PASSWORD = "a-newer-value-22";
    const [a, b] = await Promise.all([accounts.login("founder", "a-newer-value-22"), accounts.login("founder", "a-newer-value-22")]);
    expect(a.ok && b.ok).toBe(true);
    const [{ token_version }] = (await pool!.query("select token_version from app_users where username = 'founder'")).rows;
    expect(a.ok && a.user.tokenVersion).toBe(token_version);
    expect(b.ok && b.user.tokenVersion).toBe(token_version);
  });

  it("ignores stray spaces, newlines and quotes around the values in Vercel", async () => {
    process.env.ADMIN_USERNAME = " Founder\n";
    process.env.ADMIN_PASSWORD = '"a-long-admin-secret"\n';
    expect((await accounts.login("founder", "a-long-admin-secret")).ok).toBe(true);
  });

  it("creates the env admin even when other people already have accounts, and unlocks it", async () => {
    await accounts.createUser("kai", "blue-harbor-123");
    process.env.ADMIN_USERNAME = "owner";
    expect((await accounts.login("owner", "a-long-admin-secret")).ok).toBe(true);
    for (let i = 0; i < 5; i++) await accounts.login("owner", "nope-nope-nope");
    expect(await accounts.login("owner", "blue-harbor-123")).toMatchObject({ status: 429 });
    expect((await accounts.login("owner", "a-long-admin-secret")).ok).toBe(true);
    // Env credentials never help anyone else's account.
    process.env.ADMIN_USERNAME = "kai";
    process.env.ADMIN_PASSWORD = "";
    expect((await accounts.login("kai", "a-long-admin-secret")).ok).toBe(false);
  });

  it("refuses a weak ADMIN_PASSWORD rather than creating a weak admin", async () => {
    process.env.ADMIN_PASSWORD = "short";
    expect((await accounts.login("founder", "short")).ok).toBe(false);
    expect((await pool!.query("select count(*)::int as n from app_users")).rows[0].n).toBe(0);
  });

  it("locks an account for 15 minutes after 5 wrong passwords", async () => {
    await accounts.login("founder", "a-long-admin-secret");
    const made = await accounts.createUser("kai", "blue-harbor-123");
    for (let i = 0; i < 4; i++) expect(await accounts.login("kai", "nope-nope-nope")).toMatchObject({ ok: false, status: 401 });
    expect(await accounts.login("kai", "nope-nope-nope")).toMatchObject({ ok: false, status: 401 });
    // Locked now, even with the right password.
    expect(await accounts.login("kai", "blue-harbor-123")).toMatchObject({ ok: false, status: 429 });
    await pool!.query("update app_users set locked_until = now() - interval '1 minute' where id = $1", [made.user.id]);
    expect((await accounts.login("KAI", "blue-harbor-123")).ok).toBe(true);
  });

  it("gives the same answer for a wrong username and a wrong password", async () => {
    await accounts.login("founder", "a-long-admin-secret");
    const a = await accounts.login("nobody-here", "whatever-1234");
    const b = await accounts.login("founder", "whatever-1234");
    expect(a).toEqual(b);
  });

  it("manages users: generated passwords, duplicates, resets end sessions, never the last admin", async () => {
    const admin = await accounts.login("founder", "a-long-admin-secret");
    if (!admin.ok) throw new Error("no admin");
    const maya = await accounts.createUser("Maya", undefined);
    expect(maya.generated).toBe(true);
    expect((await accounts.login("maya", maya.password)).ok).toBe(true);
    await expect(accounts.createUser("maya", "another-password")).rejects.toThrow(/taken/);
    await expect(accounts.createUser("x", "another-password")).rejects.toThrow(/3–32/);

    const reset = await accounts.resetPassword(maya.user.id);
    expect(reset.user.tokenVersion).toBe(maya.user.tokenVersion + 1);
    expect((await accounts.login("maya", maya.password)).ok).toBe(false);
    expect((await accounts.login("maya", reset.password)).ok).toBe(true);

    const changed = await accounts.changePassword(maya.user.id, reset.password, "brand-new-pass-77");
    expect(changed.tokenVersion).toBe(reset.user.tokenVersion + 1);
    await expect(accounts.changePassword(maya.user.id, "wrong-current", "whatever-else-1")).rejects.toThrow(/current password/);

    await expect(accounts.removeUser(admin.user.id, admin.user.id)).rejects.toThrow(/yourself/);
    await accounts.removeUser(maya.user.id, admin.user.id);
    expect((await accounts.listUsers()).map((u) => u.username)).toEqual(["founder"]);
    const other = await accounts.createUser("second-admin", "second-in-command-9", "admin");
    await accounts.removeUser(admin.user.id, other.user.id);
    await expect(accounts.removeUser(other.user.id, 999)).rejects.toThrow(/last admin/);
  });
});
