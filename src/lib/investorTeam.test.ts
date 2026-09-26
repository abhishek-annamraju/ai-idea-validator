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
import { caseHighlights, normalizeNotes, quietNudge, trimSpeakers, withTableNotes } from "./conversation/table";
import { recommendNext } from "./recommend";
import { resumableConversation } from "./conversation/resume";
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
      pitch: { text: "Helping independent restaurants cut waste by predicting tomorrow's stock.", changed: "Named the customer", why: "Daniel asked who pays", evidence: "", assumptions: ["Owners pay monthly"] },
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
    expect(res.table!.pitch?.text).toMatch(/independent restaurants/);
    expect(res.table!.pitch?.changed).toBe("Named the customer");
    // A change nothing supports says so.
    expect(res.table!.pitch?.evidence).toMatch(/No evidence yet/);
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
      businessCase: {
        thesis: "Independent restaurants waste stock on quiet nights; a next-day forecast helps them order less.",
        targetCustomer: "Independent restaurants; demographics unknown",
        valueProposition: "Less waste",
        businessModel: "Monthly subscription",
        gtm: "Unproven",
        market: { known: [], estimates: ["Many independents"], unknowns: ["Size"] },
        economics: ["$49/month is an assumption"],
        competition: "Notebooks and memory",
        legal: { constraints: [], toVerify: ["GDPR on booking data"] },
        keyAssumptions: ["Owners pay monthly"],
        contradictions: ["Leela doubts reach; Arjun sees a large market"],
        biggestRisks: ["CAC"],
        believe: ["Owners definitely want this"],
        dontKnow: ["Who decides"],
        nextExperiments: ["Price test with 5 owners"],
        pitch: "",
      },
    });
    const notes: TableNote[] = [
      { id: "n1", kind: "legal_question", text: "Is booking data personal data under GDPR?", by: "clara", createdAt: 1 },
      { id: "n2", kind: "fact", text: "FSA allergen guidance applies", by: "clara", sources: [{ title: "FSA", url: "https://example.gov" }], createdAt: 2 },
    ];
    const res = await runLive({ ...req([user("Thanks!")]), action: "conclude", table: { notes, pitch: "Helping independent restaurants cut waste." } });
    const r = res.result!;
    expect(r.businessCase?.pitch).toBe("Helping independent restaurants cut waste.");
    expect(r.businessCase?.nextExperiments?.[0]).toMatch(/Price test/);
    expect(r.businessCase?.contradictions?.[0]).toMatch(/Leela/);
    // A sourced note lands in what's known (Clara's in the legal constraints).
    expect(r.businessCase?.legal?.constraints.join(" ")).toMatch(/FSA allergen guidance/);
    // Nothing backed by evidence in the context: "what we believe" says so rather than claiming.
    expect(r.businessCase?.believe).toEqual(["Owners definitely want this"]);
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
    expect(res.table?.pitch?.text).toMatch(/Stock forecasts for restaurants/);
    expect(res.table?.pitch?.changed).toBe("First version");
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
      if (res.table?.pitch) pitches.push(res.table.pitch.text);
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
    expect(r.businessCase?.biggestRisks?.[0]).toMatch(/legal/i);
    expect(r.businessCase?.legal?.toVerify).toContain("Whether booking data is personal data");
    expect(r.businessCase?.economics).toContain("Your number: $49 per month");
    expect(r.businessCase?.nextExperiments?.length).toBeGreaterThan(0);
    expect(r.businessCase?.believe).toEqual(["Nothing evidence-backed yet beyond what you've told us."]);
    expect(JSON.stringify(r.businessCase)).not.toMatch(/\b(score|verdict|will work|great business)\b/i);
    expect(r.newAssumptions).toContain("Your number: $49 per month");
    expect(r.newUnknowns).toContain("Whether booking data is personal data");
    expect(r.newEvidence.every((e) => e.provenance !== "fact")).toBe(true);
  });
});

describe("the final brief", () => {
  beforeEach(() => completeJSON.mockReset());

  it("carries core questions, segmentation division, emergence, cross-functional reasoning and evidence discipline", async () => {
    completeJSON.mockResolvedValue({ lines: [{ speaker: "arjun", emotion: "think", text: "Let's step back." }], notes: [], pitch: { text: "", changed: "", why: "", evidence: "", assumptions: [] }, check: { by: "", query: "" }, stoppingPoint: false, referTo: "" });
    await runLive(req([user("hello")]));
    const { system } = completeJSON.mock.calls[0][0] as { system: string };
    expect(system).toMatch(/Do the numbers actually work\?/);
    expect(system).toMatch(/What could legally, regulatorily, or contractually get in the way\?/);
    expect(system).toMatch(/Could this become a meaningful business/);
    expect(system).toMatch(/turn it into repeatable revenue/);
    expect(system).toMatch(/RESEARCH TEAM finds evidence about who experiences the problem/);
    expect(system).toMatch(/25–45 urban professionals/);
    expect(system).toMatch(/never a business score|NEVER a business score/i);
    expect(system).toMatch(/now tell me your TAM/);
    expect(system).toMatch(/large enough to matter but simple enough to sell into/);
    expect(system).toMatch(/Never move an item into another category without evidence/);
    expect(system).toMatch(/ORIGINAL IDEA/);
    expect(system).toMatch(/the user has materially clarified the pitch/);
  });

  it("a note re-sent under another kind keeps its category (only a sourced fact may move it)", () => {
    const existing = normalizeNotes([{ kind: "assumption", text: "Owners will pay monthly", by: "daniel" }]);
    expect(normalizeNotes([{ kind: "inference", text: "Owners will pay monthly.", by: "arjun" }], { existing })).toEqual([]);
    expect(normalizeNotes([{ kind: "fact", text: "Owners will pay monthly", by: "arjun" }], { existing, sources: [{ title: "Survey", url: "https://x.org" }] })[0].kind).toBe("fact");
  });

  it("selling to large companies: Leela asks who inside actually feels it", () => {
    const res = runFallback(req([user("We want to sell this to large companies.")]));
    expect(res.messages![0].speaker).toBe("leela");
    expect(res.messages![0].content).toMatch(/Who inside the company/);
    expect(res.table!.notes.some((x) => /inside the customer organisation/.test(x.text))).toBe(true);
  });

  it("the offline pitch says what changed and why, and names its (lack of) evidence", () => {
    const history: ChatMessage[] = [user("We want to sell to large companies"), said("leela", "Who inside?"), user("ops"), said("arjun", "Buyer or user?")];
    const res = runFallback(req([...history, user("It saves them time")]));
    expect(res.table?.pitch?.text).toMatch(/large companies/);
    expect(res.table?.pitch?.why).toMatch(/large companies/);
    expect(res.table?.pitch?.evidence).toMatch(/No evidence yet/);
  });

  it("live: without any evidence, 'what we now believe' holds nothing it can't back", async () => {
    completeJSON.mockResolvedValue({
      before: "b", after: "a", changes: [], newAssumptions: [], newUnknowns: [], resolvedUnknowns: [], newRisks: [], newEvidence: [], dimensionUpdates: [],
      businessCase: { thesis: "t", targetCustomer: "", valueProposition: "", businessModel: "", gtm: "", market: { known: [], estimates: [], unknowns: [] }, economics: [], competition: "", legal: { constraints: [], toVerify: [] }, keyAssumptions: ["k"], contradictions: [], biggestRisks: [], believe: ["Owners definitely want this"], dontKnow: [], nextExperiments: ["e"], pitch: "p" },
    });
    const res = await runLive({ ...req([user("Thanks!")]), action: "conclude", table: { notes: [], pitch: "p" } });
    expect(res.result!.businessCase?.believe).toEqual(["Nothing evidence-backed yet beyond what you've told us."]);
  });

  it("older snapshots still read (highlights fall back to the old fields)", () => {
    expect(caseHighlights({ pitch: "p", biggestAssumption: "a", biggestRisk: "r", nextTest: "t" })).toEqual({ thesis: "p", customer: "", assumption: "a", risk: "r", experiment: "t" });
    expect(caseHighlights({ pitch: "p", thesis: "th", targetCustomer: "c", keyAssumptions: ["a"], biggestRisks: ["r"], nextExperiments: ["t"] }).experiment).toBe("t");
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

describe("walking back in", () => {
  const conv = (personaId: string, messages: ChatMessage[], extra: Partial<ConversationRecord> = {}): ConversationRecord => ({ id: `c-${personaId}`, personaId, startedAt: 1, messages, ...extra });
  const line = (content: string, speaker?: string): ChatMessage => ({ id: `m${++n}`, role: "persona", content, speaker, createdAt: n });

  it("doesn't resume a conversation from before the team sat at the table (lines with no speaker)", () => {
    const legacy = conv("investors", [line("Take us through it like it's a first meeting."), line("Who pays?"), line("Counsel: what about liability?")]);
    expect(resumableConversation({ conversations: [legacy] }, getPersona("investors")!)).toBeUndefined();
  });

  it("resumes a real table conversation", () => {
    const table = conv("investors", [line("There you are!", "arjun"), user("hi"), line("Who pays?", "leela")]);
    expect(resumableConversation({ conversations: [table] }, getPersona("investors")!)?.id).toBe("c-investors");
  });

  it("leaves buddies and chat personas as they were", () => {
    const buddies = conv("buddies", [line("Hey!", "kai"), line("Hi!", "maya")]);
    expect(resumableConversation({ conversations: [buddies] }, getPersona("buddies")!)).toBeTruthy();
    const chat = conv("skeptic", [line("Convince me.")]);
    expect(resumableConversation({ conversations: [chat] }, getPersona("skeptic")!)).toBeTruthy();
    // An old single-voice cofounder chat doesn't come back as Arin & Nia.
    expect(resumableConversation({ conversations: [conv("cofounder", [line("Pitch me.")])] }, getPersona("cofounder")!)).toBeUndefined();
    expect(resumableConversation({ conversations: [conv("buddies", [line("x", "kai")], { endedAt: 2 })] }, getPersona("buddies")!)).toBeUndefined();
  });
});
