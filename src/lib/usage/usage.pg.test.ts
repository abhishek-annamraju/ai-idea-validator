import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

/** Recording and reporting against a real Postgres (skipped when none is reachable). */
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

(reachable ? describe : describe.skip)("usage statistics (Postgres)", async () => {
  const { useQueryForTests } = await import("../auth/db");
  const { recordUsage } = await import("./record");
  const { withUsage, tagUsage } = await import("./context");
  const { usageReport } = await import("./report");
  const { signSession } = await import("../auth/token");

  beforeEach(async () => {
    process.env.DATABASE_URL = URL;
    process.env.AUTH_SECRET = "s".repeat(40);
    await pool!.query("drop table if exists usage_events");
    useQueryForTests(async (text, params) => (await pool!.query(text, params as unknown[])).rows);
  });
  afterAll(async () => {
    await pool!.query("drop table if exists usage_events");
    await pool!.end();
  });

  async function call(user: { uid: number; u: string; sid: string }, headers: Record<string, string>, agent: string, extra: Record<string, string>, model: string, input: number, output: number) {
    const token = await signSession({ uid: user.uid, u: user.u, role: "member", v: 1, sid: user.sid }, process.env.AUTH_SECRET!);
    const req = new NextRequest("http://localhost/api/x", { headers: { cookie: `ei_session=${token}`, ...headers } });
    await withUsage(req, agent, async () => {
      tagUsage(extra);
      await recordUsage({ provider: "anthropic", model, inputTokens: input, outputTokens: output, webSearches: agent === "research:search" ? 2 : 0 });
    });
  }

  it("records each call against its user, idea, session, persona and agent, and sums them per dimension", async () => {
    const maya = { uid: 1, u: "maya", sid: "s-maya-1" };
    const kai = { uid: 2, u: "kai", sid: "s-kai-1" };
    await call(maya, { "x-ei-idea": "i1", "x-ei-idea-title": "RFP%20helper", "x-ei-session": "c1" }, "conversation", { persona: "buddies" }, "claude-sonnet-5", 1000, 200);
    await call(maya, { "x-ei-idea": "i1", "x-ei-session": "c1" }, "conversation", { persona: "buddies" }, "claude-sonnet-5", 1500, 300);
    await call(maya, { "x-ei-idea": "i1", "x-ei-session": "rs1" }, "research:search", { persona: "researcher", speaker: "vera" }, "claude-sonnet-5", 4000, 500);
    await call(kai, { "x-ei-idea": "i2", "x-ei-idea-title": "Bike%20share", "x-ei-session": "c2" }, "conversation", { persona: "mentor" }, "claude-opus-5", 800, 100);
    await recordUsage({ provider: "openai", model: "gpt-transcribe", inputTokens: 50, outputTokens: 20, audioSeconds: 12 }, { agent: "speech-to-text", username: "kai" });

    const r = await usageReport("all");
    expect(r.totals.calls).toBe(5);
    expect(r.totals.inputTokens).toBe(1000 + 1500 + 4000 + 800 + 50);
    expect(r.totals.webSearches).toBe(2);
    expect(r.totals.costPartial).toBe(false); // voice transcription is priced too (12s at $0.006/min)
    expect(r.byModel.find((g) => g.key === "gpt-transcribe")?.cost).toBeCloseTo(0.0012, 6);

    const byUser = Object.fromEntries(r.byUser.map((g) => [g.key, g]));
    expect(byUser.maya.calls).toBe(3);
    expect(byUser.maya.inputTokens).toBe(6500);
    expect(byUser.kai.calls).toBe(2);

    const idea1 = r.byIdea.find((g) => g.key === "i1")!;
    expect(idea1.label).toBe("RFP helper"); // the latest known title
    expect(idea1.outputTokens).toBe(1000);

    expect(r.byPersona.find((g) => g.key === "buddies")?.calls).toBe(2);
    expect(r.byAgent.find((g) => g.key === "research:search")?.webSearches).toBe(2);
    expect(r.bySpeaker.map((g) => g.key)).toEqual(["research:search · vera"]);
    expect(r.bySession.find((g) => g.key === "c1")?.calls).toBe(2);
    expect(r.byLoginSession.find((g) => g.key === "s-maya-1")?.label).toBe("maya");
    expect(r.byModel.map((g) => g.key).sort()).toEqual(["claude-opus-5", "claude-sonnet-5", "gpt-transcribe"]);
    // Sonnet 5 for Maya: (6500 × $2 + 1000 × $10) / 1M + 2 searches × $0.01
    expect(byUser.maya.cost).toBeCloseTo((6500 * 2 + 1000 * 10) / 1e6 + 0.02, 6);
    // Which models each group's calls went to.
    expect(byUser.kai.models.map((m) => m.model).sort()).toEqual(["claude-opus-5", "gpt-transcribe"]);
    expect(byUser.kai.models.find((m) => m.model === "gpt-transcribe")?.cost).toBeCloseTo(0.0012, 6);
    expect(idea1.models).toEqual([{ model: "claude-sonnet-5", calls: 3, cost: expect.any(Number) }]);
    expect(r.recent).toHaveLength(5);
    expect(r.recent[0].agent).toBe("speech-to-text");
  });

  it("filters by time range", async () => {
    await recordUsage({ provider: "anthropic", model: "claude-sonnet-5", inputTokens: 10, outputTokens: 1 }, { agent: "conversation" });
    await pool!.query("update usage_events set at = now() - interval '3 days'");
    await recordUsage({ provider: "anthropic", model: "claude-sonnet-5", inputTokens: 20, outputTokens: 2 }, { agent: "conversation" });
    expect((await usageReport("24h")).totals.inputTokens).toBe(20);
    expect((await usageReport("7d")).totals.inputTokens).toBe(30);
  });
});
