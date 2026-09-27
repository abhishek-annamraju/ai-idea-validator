import { describe, it, expect } from "vitest";
import { cleanHighlight, offlineSummary, summaryNote } from "./notes";

describe("notes", () => {
  it("an offline summary keeps the points actually made, in their own words, most recent last", () => {
    const pts = offlineSummary([
      { speaker: "Maya", text: "Hiii, flowers for you, and questions for later!" },
      { speaker: "You", text: "But they waste a lot on quiet nights, I think." },
      { speaker: "Kai", text: "Owners order from memory and a notebook. It mostly works, honestly." },
      { speaker: "Maya", text: "The hard part is the data: nobody counts the walk-in on a Friday. Who would?" },
      { speaker: "Kai", text: "ok" },
    ]);
    expect(pts).toEqual(["Kai: Owners order from memory and a notebook.", "Maya: The hard part is the data: nobody counts the walk-in on a Friday."]);
    expect(offlineSummary([{ speaker: "You", text: "hello there, this is me talking" }])).toEqual([]);
  });
  it("a summary becomes bullet lines; a highlight is tidied", () => {
    expect(summaryNote(["a", "b"])).toBe("• a\n• b");
    expect(cleanHighlight("  lots   of\t space\n\n\n\nhere ")).toBe("lots of space\n\nhere");
  });
});
