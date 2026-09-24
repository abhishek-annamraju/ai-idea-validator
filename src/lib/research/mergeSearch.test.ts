import { describe, expect, it } from "vitest";
import { mergeSearchNotes, SIGNAL_SCAN_GROUPS } from "./mergeSearch";
import type { SearchNotes } from "./live";

const part = (p: Partial<SearchNotes>): SearchNotes => ({ notes: "", sources: [], queries: [], consulted: [], ...p });

describe("merging the parallel signal-scan searches", () => {
  it("gives each question that needs the web its own search (the first clue is pieced together from the rest)", () => {
    expect(SIGNAL_SCAN_GROUPS).toEqual([["conversation"], ["tribe"], ["words"], ["signal"], ["outside"]]);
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
