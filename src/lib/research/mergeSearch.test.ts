import { describe, expect, it } from "vitest";
import { mergeSearchNotes } from "./mergeSearch";
import { missionLayerIds } from "./playbook";
import type { SearchNotes } from "./live";

const part = (p: Partial<SearchNotes>): SearchNotes => ({ notes: "", sources: [], queries: [], consulted: [], ...p });

describe("merging the parallel signal-scan searches", () => {
  it("searches in layers: the open web and where people talk, all of them, every time", () => {
    const m = { id: "m", step: 0, researcherIds: ["problem"], title: "", question: "", why: "", origin: "plan", status: "pending", weight: 1 } as const;
    expect(missionLayerIds({ ...m, researcherIds: ["problem"] })).toEqual(["discovery", "people", "reviews", "trend", "contradiction"]);
    expect(missionLayerIds({ ...m, step: 1, researcherIds: ["business"] })).toEqual(["evidence", "challenge"]);
  });

  it("keeps one source per URL, with all its excerpts", () => {
    const out = mergeSearchNotes([
      part({ notes: "a", sources: [{ title: "A", url: "https://a", quotes: ["one"] }], queries: ["q1"], consulted: ["https://b"] }),
      part({ notes: "b", sources: [{ title: "A", url: "https://a", quotes: ["one", "two"] }], queries: ["q1", "q2"], consulted: ["https://a"] }),
    ]);
    expect(out?.sources).toEqual([{ title: "A", url: "https://a", quotes: ["one", "two"] }]);
    expect(out?.queries).toEqual(["q1", "q2"]);
    expect(out?.consulted).toEqual(["https://b"]);
    expect(out?.notes).toBe("a\n\nb");
    expect(out?.failed).toBeUndefined();
  });

  it("only fails when none of the searches worked", () => {
    const ok = part({ sources: [{ title: "A", url: "https://a", quotes: ["x"] }] });
    const bad = part({ failed: "the web search took too long and timed out" });
    expect(mergeSearchNotes([ok, bad, null])?.failed).toBeUndefined();
    expect(mergeSearchNotes([ok, bad, null])?.notes).toMatch(/1 of 3 parallel searches didn't come back/);
    expect(mergeSearchNotes([bad, bad, null])?.failed).toMatch(/timed out/);
    expect(mergeSearchNotes([null, null, null])).toBeNull();
  });
});
