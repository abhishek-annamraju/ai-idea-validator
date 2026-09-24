import { afterEach, describe, expect, it, vi } from "vitest";
import { runMission } from "./client";
import { createSession, nextMission, startResearch } from "./director";
import { makeEmptyDimensions, type Idea } from "../types";

const idea: Idea = {
  id: "idea1",
  mode: "venture",
  status: "investigating",
  rawInput: "An assistant that drafts RFP responses for small procurement teams",
  structure: {
    headline: "RFP assistant",
    understanding: "",
    problem: "RFPs take small teams days",
    solution: "Drafts them",
    users: "Procurement teams",
    context: "",
    motivation: "",
    potentialValue: "",
    potentialMetrics: [],
    domain: "procurement",
  },
  dimensions: makeEmptyDimensions(),
  evidence: [],
  assumptions: [],
  unknowns: [],
  risks: [],
  conversations: [],
  experiments: [],
  journey: [],
  personasVisited: [],
  createdAt: 1,
  updatedAt: 1,
};

describe("the signal scan's searches", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("runs every layer of the scan side by side (no fallbacks), tells them what was searched before, and merges everything", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
      if (!init?.body) return new Response(JSON.stringify({ live: true, web: true }), { status: 200 });
      const body = JSON.parse(init.body);
      bodies.push(body);
      if (body.action === "mission_search") {
        const search = { notes: body.layer, sources: [{ title: "t", url: `https://example.org/${body.layer}`, quotes: ["q"] }], queries: [`q-${body.layer}`], consulted: [] };
        return new Response(JSON.stringify({ search }), { status: 200 });
      }
      return new Response(JSON.stringify({ output: { findings: [], sources: [], moments: [], webResearch: true } }), { status: 200 });
    });
    let s = startResearch(createSession(idea), []);
    s = { ...s, missions: s.missions.map((m, i) => (i === 1 ? { ...m, status: "done", queries: ["earlier search"] } : m)) };
    const scan = nextMission(s)!;
    await runMission(s, scan);
    const searches = bodies.filter((b) => b.action === "mission_search");
    expect(searches.map((b) => b.layer)).toEqual(["discovery", "people", "reviews", "trend", "contradiction"]);
    expect(searches.every((b) => (b.pastQueries as string[]).includes("earlier search"))).toBe(true);
    const extract = bodies.find((b) => b.action === "mission_extract") as { search: { sources: unknown[]; queries: string[] } };
    expect(extract.search.sources).toHaveLength(5);
    expect(extract.search.queries).toContain("q-people");
  });
});
