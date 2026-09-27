import { describe, it, expect } from "vitest";
import { composeGrowth } from "./growth";

describe("composeGrowth", () => {
  it("labels what exists and what's new, in that order", () => {
    expect(composeGrowth(" A meal-kit service ", "Kids' nutrition plans")).toBe("What exists today: A meal-kit service\n\nWhat I want to bring in new: Kids' nutrition plans");
  });
  it("keeps just the part you've written so far", () => {
    expect(composeGrowth("A meal-kit service", "  ")).toBe("What exists today: A meal-kit service");
    expect(composeGrowth("", "Kids' plans")).toBe("What I want to bring in new: Kids' plans");
    expect(composeGrowth("", "")).toBe("");
  });
});
