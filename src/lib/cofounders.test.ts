import { describe, it, expect, vi, beforeEach } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

const completeJSON = vi.fn();
vi.mock("./ai/claude", () => ({
  completeJSON: (o: unknown) => completeJSON(o),
  completeText: vi.fn(),
  conversationModel: () => "conv-model",
  claudeAvailable: () => true,
}));
const research = { enabled: false, sources: [] as { title: string; url: string }[] };
vi.mock("./research/webSearch", () => ({
  researchEnabled: () => research.enabled,
  runResearch: async (query: string) => ({ available: research.enabled, query, summary: "The registrar says…", sources: research.sources }),
}));

import { CAST_BY_ID, DUO_FACES, annotateNames, faceNames } from "./buddies";
import { DUO_IDS, DUO_RULES, THESIS_FIELDS, duoLaneOf } from "./cofounders";
import { getPersona } from "./personas";
import { runFallback } from "./conversation/fallback";
import { cleanPitch, normalizeBurst, runLive } from "./conversation/live";
import { brief, cleanThesis, mergeUnknowns, normalizeFounderSnapshot, NOTHING_BACKED } from "./conversation/table";
import { recommendNext } from "./recommend";
import { createSession, markConcluded } from "./research/director";
import { makeEmptyDimensions, type ChatMessage, type ConversationRecord, type FounderUnknown, type Idea, type InvestigationResult } from "./types";
import type { ConverseRequest, IdeaSnapshot } from "./conversation/contract";

const snapshot: IdeaSnapshot = {
  mode: "venture",
  pitch: "An AI tool that predicts how much stock a restaurant needs tomorrow",
  headline: "Stock forecasts for restaurants",
  understanding: "",
  problem: "Restaurants over-order and waste food on quiet nights",
  solution: "An AI forecast",
  users: "Independent restaurant owners",
  domain: "hospitality",
  openUnknowns: ["Will owners trust a forecast?"],
  openAssumptions: [],
};
let n = 0;
const user = (content: string): ChatMessage => ({ id: `u${++n}`, role: "user", content, createdAt: n });
const req = (messages: ChatMessage[], extra: Partial<ConverseRequest> = {}): ConverseRequest => ({ action: "reply", personaId: "cofounder", idea: snapshot, messages, ...extra });
const burst = (extra: Record<string, unknown> = {}) => ({
  lines: [{ speaker: "arin", emotion: "think", text: "Which part actually needs AI?" }],
  notes: [],
  pitch: { text: "", changed: "", why: "", evidence: "", assumptions: [] },
  unknowns: [],
  thesis: [],
  check: { by: "", query: "" },
  stoppingPoint: false,
  referTo: "",
  ...extra,
});
const unknown = (question: string, extra: Partial<FounderUnknown> = {}): FounderUnknown => ({
  id: `fu-${question.length}`,
  question,
  why: "",
  evidence: "",
  belief: "",
  confidence: "low",
  changeMind: "",
  nextTest: "",
  by: "arin",
  status: "open",
  createdAt: 1,
  ...extra,
});
const SCORE = /\b(score|\d+\s*\/\s*10|rating|verdict|you'?re ready|we approve|go\s*\/\s*no.go)\b/i;
const text = (s: object) => JSON.stringify(s);

describe("the Potential Cofounders", () => {
  it("are Arin and Nia on the terrace, with their faces on disk", () => {
    const p = getPersona("cofounder")!;
    expect(p.cast).toEqual(["arin", "nia"]);
    expect(p.table).toBe(true);
    expect(getPersona("tech_expert")?.id).toBe("cofounder");
    for (const id of DUO_IDS) {
      expect(CAST_BY_ID[id]).toBeTruthy();
      for (const face of Object.keys(DUO_FACES[id])) expect(existsSync(join(process.cwd(), "public", "buddies", id, `${face}.webp`))).toBe(true);
      expect(existsSync(join(process.cwd(), "public", "buddies", id, "portrait.webp"))).toBe(true);
    }
    for (const img of ["terrace.webp", "terrace-arrival.webp"]) expect(existsSync(join(process.cwd(), "public", "scenes", img))).toBe(true);
    expect(THESIS_FIELDS).toHaveLength(17);
  });

  it("know whose lane a topic is in", () => {
    expect(duoLaneOf("Should we incorporate an LLP in India?")[0]).toBe("nia");
    expect(duoLaneOf("What happens at 100 customers?")[0]).toBe("nia");
    expect(duoLaneOf("Can we build the MVP with an off-the-shelf model?")).toContain("arin");
    // "us" as a pronoun isn't the United States.
    expect(duoLaneOf("Tell us what you think")).not.toContain("nia");
  });
});

describe("the terrace, live", () => {
  beforeEach(() => {
    completeJSON.mockReset();
    research.enabled = false;
    research.sources = [];
  });

  it("the brief: potential cofounders, one open conversation, Nia isn't Clara, no score", async () => {
    completeJSON.mockResolvedValue(burst());
    await runLive(req([user("We'll build the whole platform")]));
    const { system } = completeJSON.mock.calls[0][0] as { system: string };
    expect(system).toContain("Can we actually build this");
    expect(system).toMatch(/set up, operate and scale/i);
    expect(system).toMatch(/NOT consultants/);
    expect(system).toMatch(/Never User → Arin → Nia → User/);
    expect(system).toMatch(/Clara/);
    expect(system).toMatch(/FOUNDER UNKNOWNS/);
    expect(DUO_RULES).toMatch(/Never invent costs/);
    expect(DUO_RULES).toMatch(/never a score/);
  });

  it("keeps founder unknowns and the founder thesis alive, and the napkin honest", async () => {
    completeJSON.mockResolvedValue(
      burst({
        notes: [{ kind: "fact", text: "Most restaurants use a POS", by: "arin" }],
        pitch: { text: "A next-day stock forecast for independent restaurants, starting with a manual weekly call.", changed: "Started manual", why: "Nia asked who reviews the output", evidence: "", assumptions: [] },
        unknowns: [
          { question: "Can we get POS data without a partnership?", why: "No data, no forecast", evidence: "Untested", belief: "Some POS have APIs", confidence: "some", changeMind: "APIs closed to small vendors", nextTest: "Try three POS APIs this week", by: "arin", answered: false },
          { question: "Who reviews each forecast before it goes out?", why: "Otherwise we're a services business", evidence: "", belief: "", confidence: "8/10", changeMind: "", nextTest: "", by: "nia", answered: false },
        ],
        thesis: [
          { field: "mvp", value: "A weekly forecast done by hand for five restaurants" },
          { field: "valuation", value: "$10M" },
        ],
      }),
    );
    const existing = [unknown("Who reviews each forecast before it goes out?", { id: "keep-me", evidence: "Came up at the Beach House" })];
    const res = await runLive(req([user("We'll automate the whole process with AI")], { table: { notes: [], pitch: "Stock forecasts.", unknowns: existing } }));
    const t = res.table!;
    expect(t.notes.map((x) => x.kind)).toEqual(["inference"]);
    const updated = t.unknowns!.find((u) => /reviews each forecast/.test(u.question))!;
    expect(updated.id).toBe("keep-me");
    expect(updated.evidence).toBe("Came up at the Beach House");
    // Confidence is a word, never a score.
    expect(updated.confidence).toBe("low");
    expect(t.unknowns!.find((u) => /POS data/.test(u.question))?.confidence).toBe("some");
    expect(t.thesis).toEqual({ mvp: "A weekly forecast done by hand for five restaurants" });
    expect(t.pitch?.changed).toBe("Started manual");
    expect(t.pitch?.evidence).toMatch(/No evidence yet/);
  });

  it("looks up company questions, and only a sourced claim becomes a fact", async () => {
    research.enabled = true;
    research.sources = [{ title: "Ministry of Corporate Affairs: LLP", url: "https://example.gov/llp" }];
    completeJSON
      .mockResolvedValueOnce(burst({ lines: [{ speaker: "nia", emotion: "think", text: "Let me check what an LLP actually involves." }], check: { by: "nia", query: "LLP registration requirements India" } }))
      .mockResolvedValueOnce(
        burst({
          lines: [{ speaker: "nia", emotion: "explain", text: "The MCA page says an LLP needs two designated partners. The rest is one for a CA." }],
          notes: [{ kind: "fact", text: "An LLP needs at least two designated partners (MCA)", by: "nia" }],
        }),
      );
    const res = await runLive(req([user("We'll incorporate as an LLP in India")]));
    expect(res.researched).toBe(true);
    expect(res.messages!.some((m) => m.speaker === "nia" && m.sources?.[0]?.url === "https://example.gov/llp")).toBe(true);
    expect(res.table!.notes.find((x) => x.kind === "fact")?.sources?.[0].title).toMatch(/Corporate Affairs/);
  });

  it("wraps up into a founder readiness snapshot: no score, honest beliefs, open unknowns kept", async () => {
    completeJSON.mockResolvedValue({
      before: "b",
      after: "a",
      changes: ["c"],
      newAssumptions: [],
      newUnknowns: [],
      resolvedUnknowns: [],
      newRisks: [],
      newEvidence: [],
      dimensionUpdates: [],
      founderSnapshot: {
        building: "A next-day stock forecast",
        forWhom: "Independent restaurants",
        smallestVersion: "A weekly forecast done by hand",
        howBuild: "Spreadsheet first",
        howOperate: "Nia reviews each one",
        companySetup: ["Structure: verify with Clara or a professional"],
        team: "The three of us",
        responsibilities: "Arin tech, Nia ops, you customers",
        couldBreak: ["Manual review at 100 customers"],
        believe: ["Owners definitely want this"],
        dontKnow: ["POS access"],
        changeMind: ["Owners ignore the forecast"],
        proveNext: ["Owners act on it", "POS access", "Review time per customer"],
        nextExperiment: "Hand-deliver forecasts to five restaurants for two weeks",
        thesis: "",
      },
    });
    const unknowns = [unknown("Can we get POS data without a partnership?"), unknown("Is this answered already?", { status: "answered" })];
    const res = await runLive({ ...req([user("Thanks, both")]), action: "conclude", table: { notes: [], pitch: "A forecast, done by hand first.", unknowns } });
    const s = res.result!.founderSnapshot!;
    expect(s.nextExperiment).toMatch(/five restaurants/);
    expect(s.proveNext.length).toBeGreaterThanOrEqual(3);
    // Nothing evidence-backed in the context: "what we believe" says so.
    expect(s.believe).toEqual([NOTHING_BACKED]);
    expect(s.dontKnow).toContain("Can we get POS data without a partnership?");
    expect(s.dontKnow).not.toContain("Is this answered already?");
    expect(s.thesis).toBe("A forecast, done by hand first.");
    expect(res.result!.newUnknowns).toContain("Can we get POS data without a partnership?");
    expect(text(s)).not.toMatch(SCORE);
  });
});

describe("the terrace, offline", () => {
  const offline = (said: string, before: ChatMessage[] = [], table?: ConverseRequest["table"]) => runFallback(req([...before, user(said)], table ? { table } : {}));

  it("they arrive, say hi, and inherit the investigation's unknowns", () => {
    const res = runFallback({ ...req([]), action: "open" });
    expect(new Set(res.messages!.map((m) => m.speaker))).toEqual(new Set(["arin", "nia"]));
    expect(res.table!.unknowns!.length).toBeGreaterThanOrEqual(3);
    expect(res.table!.unknowns!.some((u) => u.question === "Will owners trust a forecast?")).toBe(true);
    expect(res.table!.thesis?.building).toBe("Stock forecasts for restaurants");
    expect(res.table!.pitch?.text).toMatch(/Stock forecasts for restaurants/);
  });

  it("company setup: Nia leads, sends it to Clara or a professional, and it becomes a founder unknown", () => {
    const res = offline("We'll incorporate as an LLP in India");
    expect(res.messages![0].speaker).toBe("nia");
    const said = res.messages!.map((m) => m.content).join(" ");
    expect(said).toMatch(/Clara|CA|lawyer|professional/);
    expect(res.table!.notes.some((x) => x.kind === "legal_question" && /Clara or a professional/.test(x.text))).toBe(true);
    expect(res.table!.unknowns?.length).toBeGreaterThan(0);
    expect(res.table!.thesis?.geography).toMatch(/India/);
    expect(res.table!.thesis?.company).toMatch(/Clara or a professional/);
  });

  it("'automate everything with AI': Arin leads, Nia pushes back, and they land somewhere better", () => {
    const res = offline("We can automate the whole process with AI");
    const who = res.messages!.map((m) => m.speaker);
    expect(who[0]).toBe("arin");
    expect(who).toContain("nia");
    const nia = res.messages!.find((m) => m.speaker === "nia")!;
    expect(nia.content).toMatch(/Running it isn't/);
    expect(res.table!.thesis?.howItWorks).toMatch(/judgment/);
  });

  it("no rotation: the same person can lead twice, and not every turn has both", () => {
    const first = offline("What's the smallest MVP we could build?");
    const second = offline("And which feature would we build first?", [user("What's the smallest MVP we could build?"), ...first.messages!]);
    expect(first.messages![0].speaker).toBe("arin");
    expect(second.messages![0].speaker).toBe("arin");
    expect(first.messages!.every((m) => m.speaker === "arin")).toBe(true);
  });

  it("the thesis sharpens, and they stop at a natural point", () => {
    let history: ChatMessage[] = [];
    let pitch: string | undefined;
    let paused = false;
    const lines = ["We'd build it for independent restaurants", "Who runs onboarding?", "What does the first version look like?", "How do we hire?", "What about support?", "And customers at 100?", "What breaks first?"];
    for (const said of lines) {
      const res = offline(said, history);
      if (res.table!.pitch) pitch = res.table!.pitch.text;
      if (res.suggestion?.kind === "pause") paused = true;
      history = [...history, user(said), ...res.messages!];
    }
    expect(pitch).toMatch(/smallest version/);
    expect(paused).toBe(true);
  });

  it("wraps up into a founder readiness snapshot, with a next experiment and no score", () => {
    const unknowns = [unknown("What's the smallest version that gives a first customer real value?", { nextTest: "Walk three owners through one workflow", changeMind: "They need the whole thing" })];
    const res = runFallback({ ...req([user("We can automate the whole process with AI")]), action: "conclude", table: { notes: [], pitch: "A forecast.", unknowns, thesis: { mvp: "A weekly forecast by hand" } } });
    const r = res.result as InvestigationResult;
    const s = r.founderSnapshot!;
    expect(s.smallestVersion).toBe("A weekly forecast by hand");
    expect(s.nextExperiment).toBe("Walk three owners through one workflow");
    expect(s.proveNext.length).toBeGreaterThanOrEqual(3);
    expect(s.believe).toEqual([NOTHING_BACKED]);
    expect(s.companySetup.join(" ")).toMatch(/Clara or a professional/);
    expect(text(s)).not.toMatch(SCORE);
  });
});

describe("founder helpers", () => {
  it("merges unknowns by question, keeping ids and dropping junk", () => {
    const { all, changed } = mergeUnknowns([unknown("Who owns support?", { id: "a" })], [
      { question: "who owns support?", nextTest: "Ask two founders", answered: true },
      { question: "short" },
      { question: "Where are our first customers?", by: "nia" },
    ]);
    expect(all).toHaveLength(2);
    expect(all.find((u) => u.id === "a")?.status).toBe("answered");
    expect(changed.map((u) => u.question)).toEqual(["Who owns support?", "Where are our first customers?"]);
  });

  it("only known thesis fields survive", () => {
    expect(cleanThesis([{ field: "tech", value: "Off-the-shelf" }, { field: "score", value: "9" }, { field: "team", value: " " }])).toEqual({ tech: "Off-the-shelf" });
  });

  it("keeps the napkin to short lines, not paragraphs", () => {
    const long = "word ".repeat(100);
    expect(cleanThesis([{ field: "mvp", value: long }]).mvp!.length).toBeLessThanOrEqual(120);
    const { changed } = mergeUnknowns([], [{ question: `Can we ${long}?`, why: long, nextTest: long, by: "arin" }]);
    expect(changed[0].question.length).toBeLessThanOrEqual(160);
    expect(changed[0].why.length).toBeLessThanOrEqual(140);
    expect(changed[0].nextTest.length).toBeLessThanOrEqual(140);
    const p = cleanPitch({ text: "A thin routing layer.", changed: long, why: long, evidence: long, assumptions: [long] }, "")!;
    for (const x of [p.changed!, p.why!, p.evidence!]) expect(x.length).toBeLessThanOrEqual(120);
    expect(p.assumptions![0].length).toBeLessThanOrEqual(100);
    expect(brief("A short line.", 120)).toBe("A short line.");
    expect(brief("one two three four five six", 15)).toBe("one two three…");
  });

  it("with evidence, what we believe stays", () => {
    const s = normalizeFounderSnapshot({ building: "x", believe: ["Owners waste 10% (source)"] }, { hasEvidence: true });
    expect(s?.believe).toEqual(["Owners waste 10% (source)"]);
  });
});

describe("the journey", () => {
  const convo = (personaId: string, i: number): ConversationRecord => ({ id: `c${i}`, personaId, startedAt: i, endedAt: i + 1, messages: [] });
  function idea(extra: Partial<Idea> = {}): Idea {
    return {
      id: "i", mode: "venture", status: "investigating", rawInput: "x",
      structure: { headline: "h", understanding: "", problem: "", solution: "", users: "", context: "", motivation: "", potentialValue: "", potentialMetrics: [], domain: "hospitality" },
      dimensions: makeEmptyDimensions(), evidence: [], assumptions: [], unknowns: [], risks: [],
      conversations: [], experiments: [], journey: [], personasVisited: [], createdAt: 1, updatedAt: 1,
      ...extra,
    };
  }

  it("after the Investor Team, Nex suggests the Potential Cofounders", () => {
    const visited = ["buddies", "mentor", "domain_expert", "end_user", "investors"];
    const base = idea({ conversations: visited.map(convo), personasVisited: visited });
    const done = { ...base, research: [markConcluded({ ...createSession(base), status: "complete" }, true)] };
    const rec = recommendNext(done);
    expect(rec.primary.id).toBe("cofounder");
    expect(rec.reason).toMatch(/terrace/);
  });
});

describe("faces and names", () => {
  it("offline, Arin and Nia wear most of their faces over a conversation", () => {
    let history: ChatMessage[] = [];
    const said = ["We can automate the whole process with AI", "We'll incorporate as an LLP in India", "What's the smallest MVP we could build?", "How do we hire?", "What about support at 100 customers?", "Which feature first?", "What breaks first?"];
    for (const t of said) history = [...history, user(t), ...runFallback(req([...history, user(t)])).messages!];
    for (const id of DUO_IDS) {
      const worn = new Set(history.filter((m) => m.speaker === id).map((m) => m.emotion));
      expect(worn.size).toBeGreaterThanOrEqual(6);
    }
  });

  it("live, nobody parks on one face: a face worn twice lately gets swapped for a fitting one", () => {
    const past = (face: string): ChatMessage => ({ id: `h${++n}`, role: "persona", speaker: "arin", emotion: face, content: "…", createdAt: n });
    const out = normalizeBurst([{ speaker: "arin", emotion: "explain", text: "Here's how I'd build it." }], ["arin", "nia"], 3, [past("explain"), past("think"), past("explain"), past("grin")]);
    expect(out[0].emotion).not.toBe("explain");
    expect(faceNames("arin")).toContain(out[0].emotion);
  });

  it("the brief asks for the whole range of faces", async () => {
    completeJSON.mockReset();
    completeJSON.mockResolvedValue(burst());
    await runLive(req([user("Hi")]));
    const { system } = completeJSON.mock.calls[0][0] as { system: string };
    expect(system).toMatch(/each person should wear most of their faces/);
    for (const f of Object.keys(DUO_FACES.nia)) expect(system).toContain(`- ${f}:`);
    expect(system).toMatch(/Rohan \(B2B customer\)/);
  });

  it("says who someone is when they aren't in the scene", () => {
    expect(annotateNames("That means Rohan would buy it.", ["arin", "nia"])).toBe("That means Rohan (B2B customer) would buy it.");
    expect(annotateNames("Clara flagged it, and Nia agrees.", ["arin", "nia"])).toBe("Clara (Investor Team, legal & regulatory) flagged it, and Nia agrees.");
    // Only the first mention, never twice, and never inside other words.
    expect(annotateNames("Rohan (the buyer) said so; Rohan again.", [])).toBe("Rohan (the buyer) said so; Rohan again.");
    expect(annotateNames("Mayank and Kaiser", [])).toBe("Mayank and Kaiser");
  });
});
