import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// A plain function (not vi.fn), so a thrown error is only ever seen by the route.
let impl: (o: unknown) => Promise<unknown> = async () => null;
let calls = 0;
let available = false;
vi.mock("@/lib/ai/claude", () => ({
  completeJSON: (o: unknown) => {
    calls++;
    return impl(o);
  },
  claudeAvailable: () => available,
}));
vi.mock("@/lib/usage/context", () => ({ withUsage: (_r: unknown, _a: string, fn: () => unknown) => fn() }));

import { POST } from "./route";

const input = { evidenceIds: ["ev-a", "ev-b"], brief: { structure: { headline: "h" }, evidence: [] } };
const call = (body: unknown) => POST(new NextRequest("http://x/api/ideas/model", { method: "POST", body: JSON.stringify(body) }));

describe("/api/ideas/model", () => {
  beforeEach(() => {
    calls = 0;
    impl = async () => null;
  });

  it("offline: says so, so the derived model stands", async () => {
    available = false;
    expect(await (await call({ input, part: "core" })).json()).toEqual({ live: false });
    expect(calls).toBe(0);
  });

  it("live: maps e1…eN citations back to evidence ids", async () => {
    available = true;
    let asked: { system?: string; maxTokens?: number } = {};
    impl = async (o) => {
      asked = o as typeof asked;
      return { problem: { core: { text: "t", kind: "fact", refs: ["e2", "e7"] } } };
    };
    const r = await (await call({ input, part: "core" })).json();
    expect(r.live).toBe(true);
    expect(r.part).toBe("core");
    expect(asked.system).toMatch(/YOUR PART: the idea at a glance/);
    expect(asked.maxTokens).toBeLessThanOrEqual(2000);
    expect(r.model.problem.core.refs).toEqual(["ev-b"]);
  });

  it("a failed call falls back quietly; a bad body is a 400", async () => {
    available = true;
    impl = async () => {
      throw new Error("boom");
    };
    expect(await (await call({ input, part: "core" })).json()).toEqual({ live: false });
    expect((await call({})).status).toBe(400);
    expect((await call({ input, part: "everything" })).status).toBe(400);
  });
});
