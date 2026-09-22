import { describe, it, expect } from "vitest";
import {
  structureIdea,
  detectInitialAssumptions,
  detectInitialUnknowns,
} from "./ideaCapture";

describe("idea capture", () => {
  it("detects the domain from keywords", () => {
    expect(structureIdea("An app for hospital nurses to track patient care").domain).toBe("healthcare");
    expect(structureIdea("A tool for suppliers and procurement sourcing").domain).toBe("procurement");
  });

  it("derives a concise headline from the user's words", () => {
    const s = structureIdea("I want to build an AI assistant that helps small manufacturers with procurement.");
    expect(s.headline.length).toBeGreaterThan(0);
    expect(s.headline.length).toBeLessThanOrEqual(90);
  });

  it("suggests measurable metrics", () => {
    const s = structureIdea("Save hours of manual work and reduce cost for teams");
    expect(s.potentialMetrics.length).toBeGreaterThan(0);
  });

  it("initial assumptions and unknowns are non-empty and framed as questions", () => {
    const s = structureIdea("Small manufacturers struggle with procurement");
    expect(detectInitialAssumptions(s).length).toBeGreaterThan(0);
    const unknowns = detectInitialUnknowns(s);
    expect(unknowns.length).toBeGreaterThan(0);
    expect(unknowns.some((u) => u.includes("?"))).toBe(true);
  });

  it("handles empty input without throwing", () => {
    const s = structureIdea("");
    expect(s.headline).toBe("Untitled idea");
  });
});
