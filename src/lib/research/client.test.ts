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

  it("retries a people-only search on the open web when it found nothing, and merges everything", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
      if (!init?.body) return new Response(JSON.stringify({ live: true, web: true }), { status: 200 });
      const body = JSON.parse(init.body);
      bodies.push(body);
      if (body.action === "mission_search") {
        const found = !(body.focus?.[0] === "conversation" && !body.open);
        const search = {
          notes: `${body.focus?.[0]}${body.open ? " (open)" : ""}`,
          sources: found ? [{ title: "t", url: `https://reddit.com/r/x/${body.focus?.[0]}${body.open ? "-open" : ""}`, quotes: ["q"] }] : [],
          queries: [],
          consulted: [],
        };
        return new Response(JSON.stringify({ search }), { status: 200 });
      }
      return new Response(JSON.stringify({ output: { findings: [], sources: [], moments: [], webResearch: true } }), { status: 200 });
    });
    const s = startResearch(createSession(idea), []);
    const scan = nextMission(s)!;
    await runMission(s, scan);
    const searches = bodies.filter((b) => b.action === "mission_search");
    // Five questions, plus one open-web retry for the one that came back empty.
    expect(searches).toHaveLength(6);
    expect(searches.filter((b) => b.open)).toEqual([expect.objectContaining({ focus: ["conversation"], open: true })]);
    const extract = bodies.find((b) => b.action === "mission_extract") as { search: { sources: { url: string }[] } };
    expect(extract.search.sources.map((x) => x.url)).toContain("https://reddit.com/r/x/conversation-open");
    expect(extract.search.sources).toHaveLength(5);
  });
});
