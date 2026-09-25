import { describe, it, expect } from "vitest";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { GroupBurst, ConcludeSchema, normalizeBurst, normalizeConclusion } from "./live";
import { isExpression } from "../buddies";
import { getPersona } from "../personas";

describe("structured-output schemas", () => {
  it("convert to JSON schemas the SDK can send", () => {
    expect(zodOutputFormat(GroupBurst).type).toBe("json_schema");
    expect(zodOutputFormat(ConcludeSchema).type).toBe("json_schema");
    // The allowed faces travel with the schema as guidance for the model.
    expect(JSON.stringify(zodOutputFormat(GroupBurst).schema)).toContain("sideeye");
  });
});

describe("normalizeBurst", () => {
  it("keeps real cast members and known faces", () => {
    const out = normalizeBurst([
      { speaker: "Kai", emotion: "Laugh", text: " lol okay " },
      { speaker: "maya", emotion: "sideeye", text: "Kai. Focus." },
    ]);
    expect(out.map((m) => m.speaker)).toEqual(["kai", "maya"]);
    expect(out.map((m) => m.emotion)).toEqual(["laugh", "sideeye"]);
    expect(out[0].content).toBe("lol okay");
  });

  it("repairs unknown speakers and faces instead of dropping the reply", () => {
    const out = normalizeBurst([
      { speaker: "kai", emotion: "grin", text: "hey" },
      { speaker: "bob", emotion: "rage", text: "wait, what? no way" },
    ]);
    expect(out[1].speaker).toBe("maya"); // the other buddy picks it up
    expect(isExpression(out[1].emotion)).toBe(true);
    expect(out[1].emotion).toBe("surprised"); // inferred from the text
  });

  it("drops empty lines and caps the burst at four", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ speaker: "kai", emotion: "grin", text: i === 0 ? "  " : `line ${i}` }));
    const out = normalizeBurst(many);
    expect(out.length).toBe(4);
    expect(out.every((m) => m.content.trim())).toBe(true);
  });
});

describe("normalizeConclusion (honesty)", () => {
  const base = {
    before: "b", after: "a", changes: ["c"], newAssumptions: [], newUnknowns: [], resolvedUnknowns: [],
    newRisks: [{ statement: "r", severity: "catastrophic" }],
    dimensionUpdates: [
      { dimension: "user_need", state: "weak", note: "" },
      { dimension: "vibes", state: "strong", note: "" },
    ],
  };
  const ev = (provenance: string) => ({
    ...base,
    newEvidence: [{ statement: "s", provenance, polarity: "positive-ish", dimension: "user_need" }],
  });

  it("downgrades claimed facts and sources to inferences", () => {
    const mentor = getPersona("mentor")!;
    expect(normalizeConclusion(ev("fact"), mentor).newEvidence[0].provenance).toBe("ai_inference");
    expect(normalizeConclusion(ev("source"), mentor).newEvidence[0].provenance).toBe("ai_inference");
    expect(normalizeConclusion(ev("user_statement"), mentor).newEvidence[0].provenance).toBe("user_statement");
  });

  it("labels a simulated persona's evidence as simulated", () => {
    const simulated = { ...getPersona("mentor")!, simulated: true };
    expect(normalizeConclusion(ev("ai_inference"), simulated).newEvidence[0].provenance).toBe("simulated");
  });

  it("keeps a customer's view as that customer's perspective on the panel, never a fact", () => {
    const trio = getPersona("end_user")!;
    expect(normalizeConclusion(ev("simulated"), trio).newEvidence[0].provenance).toBe("customer_perspective");
    expect(normalizeConclusion(ev("customer_perspective"), trio).newEvidence[0].provenance).toBe("customer_perspective");
    expect(normalizeConclusion(ev("fact"), trio).newEvidence[0].provenance).toBe("ai_inference");
    expect(normalizeConclusion(ev("customer_perspective"), getPersona("mentor")!).newEvidence[0].provenance).toBe("ai_inference");
  });

  it("sanitises unknown enum values and drops unknown dimensions", () => {
    const r = normalizeConclusion(ev("assumption"), getPersona("mentor")!);
    expect(r.newEvidence[0].polarity).toBe("neutral");
    expect(r.newRisks[0].severity).toBe("medium");
    expect(r.dimensionUpdates.map((d) => d.dimension)).toEqual(["user_need"]);
  });
});
