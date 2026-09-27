import { describe, it, expect } from "vitest";
import { confidentClaims } from "./confident";

describe("the founder's most confident claims", () => {
  it("finds the certain-sounding claims, strongest first, and skips the hedged ones", () => {
    const c = confidentClaims([
      "Obviously every restaurant wastes food on quiet nights. Owners will simply use the forecast.",
      "I think pricing might be tricky. Maybe they'd pay monthly?",
      "The data is just there in the POS.",
    ]);
    expect(c.map((x) => x.claim)).toEqual([
      "Obviously every restaurant wastes food on quiet nights.",
      "Owners will simply use the forecast.",
    ]);
    expect(c[0].words).toEqual(expect.arrayContaining(["obviously", "every"]));
  });
  it("finds nothing when everything is hedged", () => {
    expect(confidentClaims(["Maybe people would use it, I'm not sure."])).toEqual([]);
  });
});
