import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { lineIsGrounded, numbersIn, quoteSupported, unsupportedLinks, unsupportedNumbers } from "./grounding";
import { groundFinding } from "./live";
import { disciplineFinding } from "./director";
import { RESEARCH_TEAM } from "./team";
import { CAST_BY_ID, TRIPLET_FACES, buddySprite, faceNames, hasFace, inferFace } from "../buddies";

describe("grounding: nothing the source didn't say", () => {
  const sources = [
    { quotes: ["Many small restaurants still order stock by phone and spreadsheet, owners told us."] },
    { quotes: ["Acme Forecast serves chains with 50 or more locations."] },
  ];

  it("keeps a sourced finding only when its quote is really in what that source was cited for", () => {
    const ok = groundFinding(
      { statement: "Small restaurants still order stock by phone and spreadsheet", sourceIndexes: [0], quote: "still order stock by phone and spreadsheet" },
      sources,
    );
    expect(ok.sourceIndexes).toEqual([0]);
    expect(ok.quote).toBe("still order stock by phone and spreadsheet");
    // a paraphrase isn't a quote
    expect(groundFinding({ statement: "Restaurants use spreadsheets", sourceIndexes: [0], quote: "restaurants love spreadsheets" }, sources).sourceIndexes).toEqual([]);
    // quoting a different source than the one claimed doesn't count
    expect(groundFinding({ statement: "x", sourceIndexes: [1], quote: "still order stock by phone and spreadsheet" }, sources).sourceIndexes).toEqual([]);
    // out-of-range index
    expect(groundFinding({ statement: "x", sourceIndexes: [7], quote: "anything at all here" }, sources).sourceIndexes).toEqual([]);
  });

  it("drops the source if the finding states a number the quote doesn't", () => {
    const invented = groundFinding(
      { statement: "Acme Forecast serves chains with 200 or more locations", sourceIndexes: [1], quote: "Acme Forecast serves chains" },
      sources,
    );
    expect(invented.sourceIndexes).toEqual([]);
    const faithful = groundFinding(
      { statement: "Acme Forecast serves chains with 50 or more locations", sourceIndexes: [1], quote: "serves chains with 50 or more locations" },
      sources,
    );
    expect(faithful.sourceIndexes).toEqual([1]);
  });

  it("…and without its source, a named competitor or number is dropped entirely", () => {
    const base = { researcherId: "business", polarity: "neutral", confidence: "high", provenance: "source" };
    const lost = groundFinding({ statement: "Acme Forecast serves chains with 200 or more locations", sourceIndexes: [1], quote: "nope" }, sources);
    expect(disciplineFinding({ ...base, statement: "Acme Forecast serves chains with 200 or more locations", kind: "competitor", sourceIndexes: lost.sourceIndexes }, []).ok).toBe(false);
  });

  it("checks what the triplets say out loud: no new numbers or links", () => {
    const corpus = "The idea: a forecaster for 3 restaurants. Source: https://example.org/report";
    expect(lineIsGrounded("You mentioned 3 restaurants — that's a start.", corpus)).toBe(true);
    expect(lineIsGrounded("About 40% of restaurants waste food.", corpus)).toBe(false);
    expect(lineIsGrounded("Have a look at www.madeup-competitor.com", corpus)).toBe(false);
    expect(unsupportedNumbers("1,200 owners", "we saw 1200 owners")).toEqual([]);
    expect(unsupportedLinks("see example.org/report", corpus)).toEqual([]);
    expect(numbersIn("It costs $4.5 and 30% more")).toEqual(["4.5", "30%"]);
    expect(quoteSupported("short", ["short"])).toBe(false); // too short to count as evidence
  });
});

describe("the Research Triplets, in person", () => {
  it("are Naya, Aarini and Vera, each with her own sprites for every face", () => {
    expect(RESEARCH_TEAM.map((r) => r.name)).toEqual(["Naya", "Aarini", "Vera"]);
    expect(RESEARCH_TEAM.map((r) => r.oneLiner)).toEqual(["Let me understand the people.", "Let me follow the money.", "Let me try to break it."]);
    for (const r of RESEARCH_TEAM) {
      expect(CAST_BY_ID[r.castId]).toBeTruthy();
      expect(existsSync(join(process.cwd(), "public", "buddies", r.castId, "portrait.webp"))).toBe(true);
      for (const f of Object.keys(TRIPLET_FACES[r.castId as "naya"])) {
        expect(existsSync(join(process.cwd(), "public", "buddies", r.castId, `${f}.webp`))).toBe(true);
      }
      for (const mood of Object.values(CAST_BY_ID[r.castId].moods)) expect(hasFace(r.castId, mood)).toBe(true);
    }
  });

  it("always wear one of their own faces", () => {
    for (const id of ["naya", "aarini", "vera"]) {
      for (const line of ["haha okay", "Wait. This keeps coming up.", "I don't know yet.", "Hmm, really?", "Exactly!"]) {
        expect(hasFace(id, inferFace(id, line))).toBe(true);
      }
      expect(buddySprite(id, "wave")).toBe(`/buddies/${id}/${CAST_BY_ID[id].moods.usual}.webp`);
      expect(faceNames(id)).toHaveLength(8);
    }
  });
});
