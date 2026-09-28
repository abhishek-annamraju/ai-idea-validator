import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";

/** Guests, feedback and the trial limit, against a real Postgres (skipped when none is reachable). */
const BASE = process.env.TEST_DATABASE_URL ?? "postgres://ei:ei-local-test@localhost:5432/ei_test";
// Its own database, so it can run alongside the other Postgres tests (they share table names).
const URL = BASE.replace(/\/[^/]+$/, "/ei_test_trial");

let pool: import("pg").Pool | null = null;
let reachable = false;
try {
  const { Pool } = await import("pg");
  const admin = new Pool({ connectionString: BASE, max: 1, connectionTimeoutMillis: 1500 });
  await admin.query("create database ei_test_trial").catch(() => undefined); // already there
  await admin.end();
  pool = new Pool({ connectionString: URL, max: 2, connectionTimeoutMillis: 1500 });
  await pool.query("select 1");
  reachable = true;
} catch {
  reachable = false;
}

(reachable ? describe : describe.skip)("guests, feedback and the trial (Postgres)", async () => {
  const { useQueryForTests } = await import("./auth/db");
  const { createGuest, login } = await import("./auth/accounts");
  const { saveFeedback, listFeedback, parseFeedback } = await import("./feedback");
  const { recordUsage } = await import("./usage/record");
  const { withUsage } = await import("./usage/context");
  const { clearTrialCache, trialUsedUp, TRIAL_HEADER, peopleUsage, setUsageLimit } = await import("./usage/limit");
  const { usageReport } = await import("./usage/report");
  const { signSession } = await import("./auth/token");

  beforeEach(async () => {
    process.env.DATABASE_URL = URL;
    process.env.AUTH_SECRET = "s".repeat(40);
    await pool!.query("drop table if exists usage_events; drop table if exists app_feedback; drop table if exists app_users");
    useQueryForTests(async (text, params) => (await pool!.query(text, params as unknown[])).rows);
    clearTrialCache();
  });
  afterAll(async () => {
    await pool!.query("drop table if exists usage_events; drop table if exists app_feedback; drop table if exists app_users");
    await pool!.end();
  });

  it("a guest is just a name: their own account, no password to log back in with, and shown by name to the admin", async () => {
    const g = await createGuest("  Priya Sharma ");
    expect(g.guestName).toBe("Priya Sharma");
    expect(g.username).toMatch(/^guest-priyasharma-[0-9a-f]{6}$/);
    expect((await login(g.username, "anything-at-all")).ok).toBe(false);
    await expect(createGuest("   ")).rejects.toThrow(/your name/);
    await recordUsage({ provider: "anthropic", model: "claude-haiku-4-5", inputTokens: 100, outputTokens: 10 }, { agent: "conversation", userId: g.id, username: g.username });
    const r = await usageReport("all");
    expect(r.byUser[0].label).toBe("Priya Sharma (guest)");
    expect(r.recent[0].username).toBe("Priya Sharma (guest)");
  });

  it("feedback is logged with who gave it, newest first", async () => {
    const f = parseFeedback({ persona: "mentor", personaName: "Remy", ideaId: "i1", ideaTitle: "Stock helper", rating: 4, comment: "  Sharp   questions " })!;
    await saveFeedback(f, { userId: 3, username: "guest-priya-abc123", guestName: "Priya" });
    await saveFeedback(parseFeedback({ persona: "buddies", rating: 2 })!, { userId: 4, username: "maya" });
    const rows = await listFeedback();
    expect(rows.map((r) => r.persona)).toEqual(["buddies", "mentor"]);
    expect(rows[1]).toMatchObject({ guestName: "Priya", personaName: "Remy", rating: 4, comment: "Sharp questions" });
    expect(parseFeedback({ persona: "mentor", rating: 9 })).toBeNull();
    // An email is optional; when given it's kept (lower-cased) and shown to the admin, and a bad one is refused.
    await saveFeedback(parseFeedback({ persona: "mentor", rating: 5, email: "  Priya@Example.COM " })!, { userId: 3 });
    expect((await listFeedback())[0]).toMatchObject({ rating: 5, email: "priya@example.com" });
    expect(rows[0].email).toBeNull();
    expect(parseFeedback({ persona: "mentor", rating: 5, email: "not-an-email" })).toBeNull();
    expect(parseFeedback({ persona: "mentor", rating: 5, email: "" })?.email).toBeNull();
    // "Give feedback": the short form is kept (only real questions and options) and read back.
    const general = parseFeedback({ persona: "app", personaName: "General (the app)", rating: 4, answers: { purpose: "A new idea", useful: ["The research team", "Hacked!"], recommend: ["Yes", "No"], bogus: "x" } })!;
    expect(general.answers).toEqual({ purpose: ["A new idea"], useful: ["The research team"], recommend: ["Yes"] });
    await saveFeedback(general, { userId: 3 });
    expect((await listFeedback())[0].answers).toEqual(general.answers);
  });

  it("once someone has spent the trial, AI routes answer 'trial reached'; the owner's 'user' account never does", async () => {
    // Sonnet 5 output at $10 / M tokens: 600k tokens ≈ $6.
    await recordUsage({ provider: "anthropic", model: "claude-sonnet-5", inputTokens: 0, outputTokens: 600_000 }, { agent: "research", userId: 7, username: "priya" });
    await recordUsage({ provider: "anthropic", model: "claude-sonnet-5", inputTokens: 0, outputTokens: 600_000 }, { agent: "research", userId: 1, username: "user" });
    await recordUsage({ provider: "anthropic", model: "claude-sonnet-5", inputTokens: 0, outputTokens: 100_000 }, { agent: "research", userId: 8, username: "kai" });
    expect(await trialUsedUp({ userId: 7, username: "priya" })).toBe(true);
    expect(await trialUsedUp({ userId: 1, username: "user" })).toBe(false);
    expect(await trialUsedUp({ userId: 8, username: "kai" })).toBe(false);

    const run = async (uid: number, u: string) => {
      const token = await signSession({ uid, u, role: "member", v: 1, sid: "s" }, process.env.AUTH_SECRET!);
      const req = new NextRequest("http://localhost/api/converse", { headers: { cookie: `ei_session=${token}` } });
      return withUsage(req, "conversation", async () => NextResponse.json({ ran: true }));
    };
    const blocked = await run(7, "priya");
    expect(blocked.status).toBe(402);
    expect(blocked.headers.get(TRIAL_HEADER)).toBe("reached");
    expect((await blocked.json()).error).toMatch(/trial usage has been reached/i);
    expect((await run(1, "user")).status).toBe(200);
    expect((await run(8, "kai")).status).toBe(200);
  });

  it("an admin sees everyone's spend against their limit, and can raise it (or put it back)", async () => {
    const g = await createGuest("Priya");
    // 600k Sonnet 5 output tokens ≈ $6, plus a 2-minute voice note ≈ $0.012.
    await recordUsage({ provider: "anthropic", model: "claude-sonnet-5", inputTokens: 0, outputTokens: 600_000 }, { agent: "research", userId: g.id, username: g.username });
    await recordUsage({ provider: "openai", model: "gpt-transcribe", audioSeconds: 120 }, { agent: "speech-to-text", userId: g.id, username: g.username });
    const who = { userId: g.id, username: g.username };
    expect(await trialUsedUp(who)).toBe(true);

    let [p] = (await peopleUsage()).filter((x) => x.userId === g.id);
    expect(p).toMatchObject({ guestName: "Priya", limit: 5, custom: false });
    expect(p.spent).toBeCloseTo(6.012, 5);

    expect(await setUsageLimit(g.id, 20)).toBe(true);
    [p] = (await peopleUsage()).filter((x) => x.userId === g.id);
    expect(p).toMatchObject({ limit: 20, custom: true });
    expect(await trialUsedUp(who)).toBe(false);

    await setUsageLimit(g.id, null);
    expect(await trialUsedUp(who)).toBe(true);
    expect(await setUsageLimit(99_999, 10)).toBe(false);
  });
});
