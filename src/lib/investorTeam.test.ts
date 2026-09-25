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
  runResearch: async (query: string) => ({ available: research.enabled, query, summary: "The regulator says…", sources: research.sources }),
}));

import { CAST_BY_ID, TABLE_FACES } from "./buddies";
import { TEAM_IDS, TABLE_RULES, laneOf } from "./investorTeam";
import { getPersona } from "./personas";
import { runFallback } from "./conversation/fallback";
import { runLive } from "./conversation/live";
import { normalizeNotes, quietNudge, trimSpeakers, withTableNotes } from "./conversation/table";
import { recommendNext } from "./recommend";
import { createSession, markConcluded } from "./research/director";
import { makeEmptyDimensions, type ChatMessage, type ConversationRecord, type Idea, type TableNote } from "./types";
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
  openUnknowns: [],
  openAssumptions: [],
};
let n = 0;
const user = (content: string): ChatMessage => ({ id: `u${++n}`, role: "user", content, createdAt: n });
const said = (speaker: string, content: string): ChatMessage => ({ id: `p${++n}`, role: "persona", speaker, emotion: "explain", content, createdAt: n });
const req = (messages: ChatMessage[], extra: Partial<ConverseRequest> = {}): ConverseRequest => ({ action: "reply", personaId: "investors", idea: snapshot, messages, ...extra });

describe("the Investor Team", () => {
  it("is one table with four friends, each with their own faces on disk", () => {
    const p = getPersona("investors")!;
    expect(p.name).toBe("The Investor Team");
    expect(p.table).toBe(true);
    expect(p.cast).toEqual(["arjun", "leela", "daniel", "clara"]);
    expect(getPersona("legal")?.id).toBe("investors");
    for (const id of TEAM_IDS) {
      expect(CAST_BY_ID[id]).toBeTruthy();
      for (const face of Object.keys(TABLE_FACES[id])) expect(existsSync(join(process.cwd(), "public", "buddies", id, `${face}.webp`))).toBe(true);
      expect(existsSync(join(process.cwd(), "public", "buddies", id, "portrait.webp"))).toBe(true);
    }
    for (const img of ["beach.webp", "beach-arrival.webp", "investor-team.webp"]) expect(existsSync(join(process.cwd(), "public", "scenes", img))).toBe(true);
    // The legal & regulatory friend isn't a second "Maya".
    expect(CAST_BY_ID.clara.name).toBe("Clara");
  });

  it("knows whose lane a topic is in", () => {
    expect(laneOf("We'll charge $49 per month")).toContain("daniel");
    expect(laneOf("Is this allowed under GDPR?")).toContain("clara");
    expect(laneOf("We'll find customers through LinkedIn")).toContain("leela");
    expect(laneOf("How big is the market, and what's our moat?")).toContain("arjun");
  });
});

describe("the table, live", () => {
  beforeEach(() => {
    completeJSON.mockReset();
    research.enabled = false;
    research.sources = [];
  });

  it("writes one shared conversation: relevance, not rotation; Clara separates questions from restrictions", async () => {
    completeJSON.mockResolvedValue({ lines: [{ speaker: "daniel", emotion: "think", text: "What's that number based on?" }], notes: [], pitch: "", check: { by: "", query: "" }, stoppingPoint: false, referTo: "" });
    await runLive(req([user("We'll charge $49 a month")]));
    const { system } = completeJSON.mock.calls[0][0] as { system: string };
    for (const name of ["Arjun", "Leela", "Daniel", "Clara"]) expect(system).toContain(name);
    expect(system).toMatch(/NOT EVERYONE SPEAKS EVERY TURN/);
    expect(system).toMatch(/NEVER a fixed rotation/);
    expect(system).toMatch(/POTENTIAL LEGAL QUESTION/);
    expect(system).toMatch(/NEVER fabricates numbers/);
    expect(TABLE_RULES).toMatch(/Silence is allowed/);
  });

  it("keeps the napkin honest and the pitch evolving", async () => {
    completeJSON.mockResolvedValue({
      lines: [{ speaker: "daniel", emotion: "think", text: "We don't know that yet. Let's mark it as an assumption." }],
      notes: [
        { kind: "financial_assumption", text: "Price of $49/month is unvalidated", by: "daniel" },
        { kind: "fact", text: "Restaurants waste 10% of food", by: "arjun" },
      ],
      pitch: "Helping independent restaurants cut waste by predicting tomorrow's stock.",
      check: { by: "", query: "" },
      stoppingPoint: false,
      referTo: "",
    });
    const res = await runLive(req([user("We'll charge $49 a month")], { table: { notes: [], pitch: "Stock forecasts." } }));
    const kinds = res.table!.notes.map((x) => x.kind);
    expect(kinds).toContain("financial_assumption");
    // A "fact" without a source this turn is only somebody's inference.
    expect(kinds).not.toContain("fact");
    expect(kinds).toContain("inference");
    expect(res.table!.pitch).toMatch(/independent restaurants/);
  });

  it("doesn't let all four pile in on a single-lane point", async () => {
    completeJSON.mockResolvedValue({
      lines: TEAM_IDS.map((id) => ({ speaker: id, emotion: "explain", text: `${id} has a thought.` })),
      notes: [],
      pitch: "",
      check: { by: "", query: "" },
      stoppingPoint: false,
      referTo: "",
    });
    const res = await runLive(req([user("We'll charge $49 a month")]));
    expect(new Set(res.messages!.map((m) => m.speaker)).size).toBeLessThanOrEqual(3);
  });

  it("looks it up when it matters, and only a sourced claim becomes a fact", async () => {
    research.enabled = true;
    research.sources = [{ title: "Food Standards Agency: allergen rules", url: "https://example.gov/allergens" }];
    completeJSON
      .mockResolvedValueOnce({
        lines: [{ speaker: "clara", emotion: "sip", text: "That's something we'd need to verify. Let me look it up." }],
        notes: [],
        pitch: "",
        check: { by: "clara", query: "UK allergen labelling rules for restaurant stock software" },
        stoppingPoint: false,
        referTo: "",
      })
      .mockResolvedValueOnce({
        lines: [{ speaker: "clara", emotion: "point", text: "The Food Standards Agency guidance says allergen info must be accurate. That's a real constraint." }],
        notes: [{ kind: "fact", text: "Allergen information must be accurate (FSA guidance)", by: "clara" }],
        pitch: "",
        check: { by: "", query: "" },
        stoppingPoint: false,
        referTo: "",
      });
    const res = await runLive(req([user("Do we need to worry about allergen rules?")]));
    expect(res.researched).toBe(true);
    const clara = res.messages!.filter((m) => m.speaker === "clara");
    expect(clara.some((m) => m.sources?.[0]?.url === "https://example.gov/allergens")).toBe(true);
    const fact = res.table!.notes.find((x) => x.kind === "fact");
    expect(fact?.sources?.[0].title).toMatch(/Food Standards/);
  });

  it("without web search, a check becomes an open question, not a guess", async () => {
    completeJSON.mockResolvedValue({
      lines: [{ speaker: "clara", emotion: "sip", text: "That's something we'd need to verify." }],
      notes: [],
      pitch: "",
      check: { by: "clara", query: "GDPR rules for restaurant booking data" },
      stoppingPoint: false,
      referTo: "",
    });
    const res = await runLive(req([user("Is the booking data a GDPR issue?")]));
    expect(completeJSON).toHaveBeenCalledTimes(1);
    expect(res.table!.notes.some((x) => x.kind === "legal_question" && /GDPR/.test(x.text))).toBe(true);
  });

  it("offers a natural stopping point", async () => {
    completeJSON.mockResolvedValue({ lines: [{ speaker: "arjun", emotion: "point", text: "Okay. I think we've actually moved this forward." }], notes: [], pitch: "", check: { by: "", query: "" }, stoppingPoint: true, referTo: "" });
    const res = await runLive(req([user("So what do you all think?")]));
    expect(res.suggestion?.kind).toBe("pause");
  });

  it("wraps up into a business case, with sourced notes as evidence and legal questions as unknowns", async () => {
    completeJSON.mockResolvedValue({
      before: "b",
      after: "a",
      changes: ["c"],
      newAssumptions: [],
      newUnknowns: [],
      resolvedUnknowns: [],
      newRisks: [],
      newEvidence: [{ statement: "You believe owners will pay monthly", provenance: "fact", polarity: "neutral", dimension: "economics" }],
      dimensionUpdates: [],
      businessCase: { stronger: ["Clearer customer"], weaker: ["Economics unproven"], learned: ["CAC unknown"], stillUnknown: ["GDPR"], biggestAssumption: "Owners pay monthly", biggestRisk: "CAC", nextTest: "Price test with 5 owners", pitch: "" },
    });
    const notes: TableNote[] = [
      { id: "n1", kind: "legal_question", text: "Is booking data personal data under GDPR?", by: "clara", createdAt: 1 },
      { id: "n2", kind: "fact", text: "FSA allergen guidance applies", by: "clara", sources: [{ title: "FSA", url: "https://example.gov" }], createdAt: 2 },
    ];
    const res = await runLive({ ...req([user("Thanks!")]), action: "conclude", table: { notes, pitch: "Helping independent restaurants cut waste." } });
    const r = res.result!;
    expect(r.businessCase?.pitch).toBe("Helping independent restaurants cut waste.");
    expect(r.businessCase?.nextTest).toMatch(/Price test/);
    expect(r.newUnknowns).toContain("Is booking data personal data under GDPR?");
    expect(r.newEvidence.find((e) => e.statement === "FSA allergen guidance applies")?.provenance).toBe("source");
    // Talking never produces a "fact".
    expect(r.newEvidence.find((e) => /owners will pay/.test(e.statement))?.provenance).toBe("ai_inference");
  });
});

describe("the table, offline", () => {
  const offline = (text: string, before: ChatMessage[] = []) => runFallback(req([...before, user(text)]));

  it("opens with Arjun waving you over, and a first pitch", () => {
    const res = runFallback({ ...req([]), action: "open" });
    expect(res.messages![0].speaker).toBe("arjun");
    expect(res.messages![0].emotion).toBe("wave");
    expect(res.table?.pitch).toMatch(/Stock forecasts for restaurants/);
  });

  it("the person whose lane it is leads", () => {
    expect(offline("We'll charge $49 per month per restaurant").messages![0].speaker).toBe("daniel");
    expect(offline("What about GDPR and the reservation data?").messages![0].speaker).toBe("clara");
    expect(offline("We'll get customers through LinkedIn").messages![0].speaker).toBe("leela");
  });

  it("not everyone speaks, and there's no rotation", () => {
    const history: ChatMessage[] = [];
    const leads: string[] = [];
    for (const t of ["I think it's a good idea", "It saves time", "Owners are busy"]) {
      const res = runFallback(req([...history, user(t)]));
      expect(res.messages!.length).toBeLessThanOrEqual(3);
      leads.push(res.messages![0].speaker!);
      history.push(user(t), ...res.messages!);
    }
    expect(new Set(leads).size).toBeLessThan(4);
  });

  it("tracks what you say for what it is", () => {
    const money = offline("We'll charge $49 per month");
    expect(money.table!.notes.some((x) => x.kind === "financial_assumption" && /\$49/.test(x.text))).toBe(true);
    const law = offline("Is the reservation data covered by GDPR?");
    expect(law.table!.notes.some((x) => x.kind === "legal_question")).toBe(true);
  });

  it("the pitch sharpens as you talk", () => {
    const history: ChatMessage[] = [];
    const pitches: string[] = [];
    for (let i = 0; i < 6; i++) {
      const res = runFallback(req([...history, user(i === 4 ? "We'd sell through partnerships at $49 a month" : `point ${i}`)], { table: { notes: [], pitch: pitches[pitches.length - 1] ?? "" } }));
      if (res.table?.pitch) pitches.push(res.table.pitch);
      history.push(user(`point ${i}`), ...res.messages!);
    }
    expect(pitches.length).toBe(2);
    expect(pitches[1]).not.toBe(pitches[0]);
    expect(pitches[1]).toMatch(/Independent restaurant owners|independent restaurant owners/);
  });

  it("wraps up into a business case, honestly", () => {
    const notes = normalizeNotes([
      { kind: "financial_assumption", text: "Your number: $49 per month", by: "daniel" },
      { kind: "legal_question", text: "Whether booking data is personal data", by: "clara" },
    ]);
    const res = runFallback({ ...req([user("hello")]), action: "conclude", table: { notes, pitch: "Cutting restaurant waste." } });
    const r = res.result!;
    expect(r.businessCase?.pitch).toBe("Cutting restaurant waste.");
    expect(r.businessCase?.biggestRisk).toMatch(/legal/i);
    expect(r.newAssumptions).toContain("Your number: $49 per month");
    expect(r.newUnknowns).toContain("Whether booking data is personal data");
    expect(r.newEvidence.every((e) => e.provenance !== "fact")).toBe(true);
  });
});

describe("table helpers", () => {
  it("a fact needs a source", () => {
    expect(normalizeNotes([{ kind: "fact", text: "Market is $2bn", by: "arjun" }])[0].kind).toBe("inference");
    const sourced = normalizeNotes([{ kind: "fact", text: "Market is $2bn", by: "arjun" }], { sources: [{ title: "Report", url: "https://x.org" }] });
    expect(sourced[0].kind).toBe("fact");
    expect(sourced[0].sources?.[0].url).toBe("https://x.org");
  });

  it("nudges someone who's been quiet a while, without forcing a rotation", () => {
    const history: ChatMessage[] = [];
    for (let i = 0; i < 5; i++) history.push(user("What do you think about the price?"), said("arjun", "Let's step back."), said("leela", "And customers?"), said("daniel", "Numbers."));
    expect(quietNudge(history)).toMatch(/Clara/);
    expect(quietNudge(history.slice(0, 4))).toBe("");
  });

  it("trims a four-way pile-on unless the point crosses disciplines", () => {
    const lines = TEAM_IDS.map((id) => said(id, "x"));
    expect(new Set(trimSpeakers(lines, "price?").map((l) => l.speaker)).size).toBe(3);
    expect(new Set(trimSpeakers(lines, "We'll sell to customers at $49/month and store their personal data").map((l) => l.speaker)).size).toBe(4);
  });

  it("folds tracked notes into the wrap-up", () => {
    const r = withTableNotes(
      { before: "", after: "", changes: [], newEvidence: [], newAssumptions: [], newUnknowns: [], resolvedUnknowns: [], newRisks: [], dimensionUpdates: [], sources: [] },
      [{ id: "1", kind: "hypothesis", text: "Chains care more", by: "leela", createdAt: 1 }],
      "investors",
    );
    expect(r.newAssumptions).toEqual([]);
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

  it("after the Customer Trio, Nex suggests the Investor Team", () => {
    const visited = ["buddies", "mentor", "domain_expert", "end_user"];
    const base = idea({ conversations: visited.map(convo), personasVisited: visited });
    const done = { ...base, research: [markConcluded({ ...createSession(base), status: "complete" }, true)] };
    const rec = recommendNext(done);
    expect(rec.primary.id).toBe("investors");
    expect(rec.reason).toMatch(/Beach House/);
  });
});
