import { describe, it, expect } from "vitest";
import { makeEmptyDimensions, type Idea } from "../types";
import { buildResearchContext } from "./context";
import {
  addUserMission,
  continueResearch,
  createSession,
  disciplineFinding,
  domainStatus,
  informationValue,
  ingestMission,
  investigateRabbitHole,
  isComplete,
  markMissionRunning,
  nextMission,
  observatoryUpdate,
  progress,
  routeQuestion,
  planResearch,
  pauseResearch,
  resumeResearch,
  estimateRemainingMs,
  formatRemaining,
  startResearch,
  topFindings,
  type MissionOutput,
  retrySignalScan,
  bestScanFinding,
  wrapUpResearch,
  markConcluded,
  WRAPPED_UP_EARLY,
} from "./director";
import { notificationFor } from "./notify";
import { answerOffline, concludeOffline, meetingOpen, meetingReply, planFeedback, prioritiesFrom, runMissionOffline } from "./fallback";
import { RESEARCH_TEAM } from "./team";
import type { ResearchFinding, ResearchSession } from "./types";

function idea(extra: Partial<Idea> = {}): Idea {
  return {
    id: "idea1",
    mode: "venture",
    status: "investigating",
    rawInput: "An assistant that automates RFQs for small manufacturers so procurement stops living in email",
    structure: {
      headline: "RFQ automation for small manufacturers",
      understanding: "You're exploring automating RFQs for small manufacturers.",
      problem: "Small manufacturers spend days chasing supplier quotes by email.",
      solution: "An assistant that sends RFQs and compares quotes.",
      users: "Procurement leads at small manufacturers",
      context: "",
      motivation: "",
      potentialValue: "",
      potentialMetrics: [],
      domain: "procurement",
    },
    dimensions: makeEmptyDimensions(),
    evidence: [
      {
        id: "e1",
        statement: "Buyers may not trust automated supplier recommendations",
        provenance: "ai_inference",
        polarity: "contradictory",
        dimension: "user_need",
        createdAt: 1,
      },
    ],
    assumptions: [
      { id: "a1", statement: "Procurement leads will pay for a tool that saves them time", tested: false, createdAt: 1 },
      { id: "a2", statement: "Supplier data can be pulled from existing ERP systems", tested: false, createdAt: 1 },
      { id: "a3", statement: "People complain about chasing quotes", tested: false, createdAt: 1 },
    ],
    unknowns: [
      { id: "u1", question: "Would suppliers respond to automated RFQs?", resolved: false, createdAt: 1 },
      { id: "u2", question: "Which competitors already automate RFQs?", resolved: false, createdAt: 1 },
    ],
    risks: [],
    conversations: [
      {
        id: "c1",
        personaId: "buddies",
        startedAt: 1,
        endedAt: 2,
        messages: [],
        result: {
          before: "",
          after: "The pain seems real, but trust in automated picks is the open question.",
          changes: ["Trust came up twice", "Buyers want to stay in control"],
          newEvidence: [],
          newAssumptions: [],
          newUnknowns: [],
          resolvedUnknowns: [],
          newRisks: [],
          dimensionUpdates: [],
          sources: [],
        },
      },
    ],
    experiments: [],
    journey: [{ id: "j1", kind: "conversation", title: "Talked with buddies", createdAt: 2 }],
    personasVisited: ["buddies"],
    createdAt: 1,
    updatedAt: 2,
    ...extra,
  };
}

/** Run the whole plan with the offline engine, like the background runner does. */
function runAll(s: ResearchSession): ResearchSession {
  let guard = 0;
  let m = nextMission(s);
  while (m && guard++ < 50) {
    s = markMissionRunning(s, m.id);
    s = ingestMission(s, m.id, runMissionOffline(s, m));
    // After the signal scan they wait for your go-ahead.
    if (s.pauseReason === "signal_scan") s = resumeResearch(s);
    m = nextMission(s);
  }
  return s;
}

describe("the research team", () => {
  it("is exactly three researchers with distinct beats", () => {
    expect(RESEARCH_TEAM.map((r) => r.title)).toEqual(["Problem, People & Need", "Business & Competition", "Technology & Operations"]);
  });
});

describe("research context", () => {
  it("starts from everything the idea already knows, not a blank page", () => {
    const c = buildResearchContext(idea(), ["Would hospitals pay?"]);
    expect(c.idea.headline).toMatch(/RFQ/);
    expect(c.conversations[0].after).toMatch(/trust/);
    expect(c.assumptions).toHaveLength(3);
    expect(c.unknowns).toHaveLength(2);
    expect(c.contradictions.join(" ")).toMatch(/trust/);
    expect(c.userPriorities).toEqual(["Would hospitals pay?"]);
    expect(c.whatIKnow).toHaveLength(10);
  });
});

describe("the meeting", () => {
  it("they don't quiz you: one line of what they understood, the plan, then one question", () => {
    const s = createSession(idea());
    const lines = meetingOpen(s.context, false, planResearch(s));
    expect(lines[0].text).toMatch(/^So here's what we understood:/);
    for (const r of RESEARCH_TEAM) expect(lines.some((l) => l.speaker === r.id)).toBe(true);
    expect(lines.map((l) => l.text).join(" ")).toMatch(/signal scan/);
    expect(lines.map((l) => l.text).join(" ")).toMatch(/web search isn't switched on/);
    const questions = lines.filter((l) => /\?\s*$/.test(l.text));
    expect(questions).toHaveLength(1);
    expect(lines[lines.length - 1]).toBe(questions[0]);
    expect(questions[0].text).toMatch(/change, add or drop/);
  });

  it("your answer becomes priorities; 'go ahead' becomes none", () => {
    expect(prioritiesFrom("go ahead")).toEqual([]);
    expect(prioritiesFrom("Looks good. Go ahead.")).toEqual([]);
    expect(prioritiesFrom("I want to know whether hospitals would actually pay for this. I'm worried the data isn't available.")).toHaveLength(2);
  });

  it("reads changes to the plan: additions become priorities, 'skip …' drops that item", () => {
    const s = createSession(idea());
    const plan = planResearch(s);
    const fb = planFeedback("Also check whether hospitals would actually pay for this. Skip the competitor part, I know it well.", plan);
    expect(fb.priorities).toEqual(["Also check whether hospitals would actually pay for this."]);
    expect(fb.skip).toEqual(["Who already solves this"]);
    const started = startResearch(s, fb.priorities, fb.skip);
    expect(started.missions.find((m) => m.title === "Who already solves this")?.status).toBe("skipped");
    expect(started.missions.some((m) => m.origin === "user")).toBe(true);
    expect(started.missions.find((m) => m.step === 0)?.status).toBe("pending");
  });

  it("acknowledges changes with the right person, then says it takes a while and you needn't wait", () => {
    const c = buildResearchContext(idea());
    const lines = meetingReply(c, { priorities: ["Would hospitals actually pay for this?", "I'm worried the data isn't available."], skip: [] }, true);
    expect(lines.find((l) => /hospitals/.test(l.text))?.speaker).toBe("business");
    expect(lines.find((l) => /data isn't available/.test(l.text))?.speaker).toBe("technology");
    const tail = lines.slice(-3).map((l) => l.text).join(" ");
    expect(tail).toMatch(/takes a while/);
    expect(tail).toMatch(/don't have to wait/);
    expect(lines.some((l) => /\?\s*$/.test(l.text))).toBe(false);
    expect(meetingReply(c, { priorities: [], skip: [] }, true)[0].text).toMatch(/plan as it is/);
  });
});

describe("the research plan", () => {
  it("starts with the joint signal scan, puts your questions first, and routes them to the right person", () => {
    const s = startResearch(createSession(idea()), ["Would hospitals actually pay for this?", "Is the data even available?"]);
    expect(s.status).toBe("researching");
    const first = nextMission(s)!;
    expect(first.step).toBe(0);
    expect(first.researcherIds).toHaveLength(3);
    const user = s.missions.filter((m) => m.origin === "user");
    expect(user.map((m) => m.researcherIds[0])).toEqual(["business", "technology"]);
    // after the scan, your questions come before the rest
    const afterScan = ingestMission(markMissionRunning(s, first.id), first.id, runMissionOffline(s, first));
    expect(nextMission(afterScan)).toBeUndefined(); // waiting for your go-ahead
    expect(nextMission(resumeResearch(afterScan))?.origin).toBe("user");
  });

  it("doesn't repeat what earlier research already covered", () => {
    const earlier = runAll(startResearch(createSession(idea()), []));
    const again = startResearch(createSession(idea({ research: [earlier] })), []);
    // earlier findings are part of the context…
    expect(again.context.previousResearch.length).toBeGreaterThan(0);
    // …and a finding that repeats one is discarded, not re-reported
    const m = nextMission(again)!;
    const out = runMissionOffline(again, m);
    const s2 = ingestMission(markMissionRunning(again, m.id), m.id, out);
    expect(s2.discarded.some((d) => d.reason === "Already known.")).toBe(true);
  });
});

describe("evidence discipline", () => {
  const base = { researcherId: "business", polarity: "neutral", confidence: "medium", sourceIndexes: [] as number[] };
  it("never lets an unsourced claim pass as fact, and drops unsourced numbers, companies and prices", () => {
    const asFact = disciplineFinding({ ...base, statement: "Buyers hate email", kind: "pattern", provenance: "fact" }, []);
    expect(asFact.ok && asFact.finding.provenance).toBe("ai_inference");
    expect(disciplineFinding({ ...base, statement: "The market is worth $4B", kind: "signal", provenance: "fact" }, []).ok).toBe(false);
    expect(disciplineFinding({ ...base, statement: "Acme does this already", kind: "competitor", provenance: "source" }, []).ok).toBe(false);
    expect(disciplineFinding({ ...base, statement: "It costs too much", kind: "money", provenance: "ai_inference" }, []).ok).toBe(false);
  });
  it("keeps your own numbers, and marks sourced claims as sourced", () => {
    const yours = disciplineFinding({ ...base, statement: "You said you spend 3 hours a day on quotes", kind: "pattern", provenance: "user_statement" }, []);
    expect(yours.ok).toBe(true);
    const sourced = disciplineFinding({ ...base, statement: "Acme automates RFQs", kind: "competitor", provenance: "ai_inference" }, ["src1"]);
    expect(sourced.ok && sourced.finding.provenance).toBe("source");
  });
});

describe("streaming research into the session", () => {
  const live: MissionOutput = {
    webResearch: true,
    sources: [
      { title: "Forum thread on RFQ pain", url: "https://example.org/a" },
      { title: "Acme RFQ product page", url: "https://example.org/b" },
      { title: "Forum thread on RFQ pain (dup)", url: "https://example.org/a" },
    ],
    findings: [
      { researcherId: "problem", statement: "Small manufacturers repeatedly complain about chasing supplier quotes by email", kind: "pattern", provenance: "source", polarity: "supporting", dimension: "problem_severity", sourceIndexes: [0], confidence: "high", signal: "words" },
      { researcherId: "business", statement: "Acme already automates RFQs, but only for large enterprises with ERP integration", kind: "competitor", provenance: "source", polarity: "neutral", dimension: "competition", sourceIndexes: [1], confidence: "high", surprising: true },
      { researcherId: "technology", statement: "ERP integration is the main technical dependency for automated RFQs", kind: "dependency", provenance: "ai_inference", polarity: "neutral", dimension: "technical_feasibility", sourceIndexes: [], confidence: "medium" },
      { researcherId: "problem", statement: "Most small manufacturers say chasing quotes is not a real problem for them", kind: "pattern", provenance: "source", polarity: "contradictory", dimension: "problem_severity", sourceIndexes: [2], confidence: "medium", challenges: "The problem is painful" },
      { researcherId: "business", statement: "The market is worth $4B", kind: "signal", provenance: "fact", polarity: "supporting", sourceIndexes: [], confidence: "high" },
    ],
    moments: [
      {
        lines: [
          { researcherId: "business", text: "All of them require ERP integration." },
          { researcherId: "technology", text: "ERP integration is also my biggest dependency." },
          { researcherId: "problem", text: "That might explain why smaller customers aren't adopting." },
        ],
        aboutFindings: [1, 2],
      },
    ],
    rabbitHole: { researcherId: "problem", title: "Trust, not accuracy", why: "Buyers worry about trusting automated picks.", question: "Is trust the real barrier?", valuable: true },
  };

  it("folds findings in with sources, links, contradictions, a rabbit hole and team moments", () => {
    let s = startResearch(createSession(idea()), []);
    const m = nextMission(s)!;
    s = ingestMission(markMissionRunning(s, m.id), m.id, live);
    expect(s.sources).toHaveLength(2); // deduplicated by URL
    expect(s.findings).toHaveLength(4); // the unsourced $4B claim was dropped
    expect(s.discarded.some((d) => /number/.test(d.reason))).toBe(true);
    expect(s.webResearch).toBe(true);
    const erp = s.findings.filter((f) => /ERP/.test(f.statement));
    expect(erp[0].relatedFindingIds).toContain(erp[1].id); // cross-domain link
    expect(s.contradictions).toHaveLength(1);
    expect(s.rabbitHoles[0].status).toBe("open");
    expect(s.moments[0].lines).toHaveLength(3);
    const notified = s.events.filter((e) => e.notify).map((e) => e.type);
    expect(notified).toContain("RESEARCH_CONTRADICTION_FOUND");
    expect(notified).toContain("RESEARCH_RABBIT_HOLE_FOUND");
    expect(progress(s).pct).toBeGreaterThan(0);
  });

  it("ranks by information value: challenges, surprises and sourced evidence beat open leads", () => {
    let s = startResearch(createSession(idea()), []);
    const m = nextMission(s)!;
    s = ingestMission(markMissionRunning(s, m.id), m.id, live);
    const top = topFindings(s);
    expect(top[0].challenges || top[0].surprising).toBeTruthy();
    const values = top.map((f) => informationValue(f, s));
    expect([...values].sort((a, b) => b - a)).toEqual(values);
  });

  it("pushes new findings into the Observatory once, with their sources", () => {
    let s = startResearch(createSession(idea()), []);
    const m = nextMission(s)!;
    s = ingestMission(markMissionRunning(s, m.id), m.id, live);
    const upd = observatoryUpdate(s)!;
    expect(upd.result.newEvidence.find((e) => /Acme/.test(e.statement))?.source?.url).toBe("https://example.org/b");
    expect(upd.result.newEvidence.every((e) => e.personaId === "researcher")).toBe(true);
    expect(upd.result.newRisks.some((r) => /ERP/.test(r.statement))).toBe(true);
    expect(observatoryUpdate({ ...s, appliedFindingIds: upd.findingIds })).toBeNull();
  });
});

describe("the whole offline investigation", () => {
  it("runs to completion honestly: nothing claimed as fact, progress is real, a next step is offered", () => {
    const s = runAll(startResearch(createSession(idea()), ["Would procurement leads actually pay for this?"]));
    expect(s.status).toBe("complete");
    expect(isComplete(s)).toBe(true);
    expect(progress(s).pct).toBe(100);
    expect(s.findings.length).toBeGreaterThan(5);
    expect(s.findings.every((f) => f.provenance !== "fact" && f.provenance !== "source")).toBe(true);
    expect(s.sources).toHaveLength(0);
    expect(s.events.map((e) => e.type)).toContain("RESEARCH_COMPLETED");
    expect(s.synthesis?.nextBest.label).toBeTruthy();
    expect(s.synthesis?.stillUnknown.length).toBeGreaterThan(0);
    expect(s.findings.some((f) => f.answersPriority)).toBe(true);
    for (const r of RESEARCH_TEAM) expect(domainStatus(s, r.id).headline).toBeTruthy();
  });

  it("finds a rabbit hole in what your conversations keep returning to, and chasing it adds a mission", () => {
    let s = runAll(startResearch(createSession(idea()), []));
    const rh = s.rabbitHoles[0];
    expect(rh?.title).toMatch(/trust/i);
    s = investigateRabbitHole(s, rh.id);
    expect(s.status).toBe("researching");
    expect(isComplete(s)).toBe(false);
    s = runAll(s);
    expect(s.rabbitHoles[0].status).toBe("done");
    expect(s.status).toBe("complete");
  });

  it("can keep going on the biggest unknowns", () => {
    const s = continueResearch(runAll(startResearch(createSession(idea()), [])));
    expect(s.status).toBe("researching");
    expect(s.missions.some((m) => m.origin === "follow_up" && m.status === "pending")).toBe(true);
  });
});

describe("talking to the team", () => {
  const s = runAll(startResearch(createSession(idea()), []));
  it("routes questions to whoever owns them, without needing a name", () => {
    expect(routeQuestion("Who are the competitors?", s).lead).toBe("business");
    expect(routeQuestion("Do users actually care about this?", s).lead).toBe("problem");
    expect(routeQuestion("Can we technically build this?", s).lead).toBe("technology");
    expect(routeQuestion("@Vera what do you think about pricing?", s).lead).toBe("technology");
  });

  it("'why did you say that?' goes to whoever's finding it was", () => {
    const f = s.findings.find((x) => x.researcherId === "technology")!;
    expect(routeQuestion(`Why did you say "${f.statement}"?`, s).lead).toBe("technology");
  });

  it("answers from what they actually found, and a request becomes a mission", () => {
    const a = answerOffline(s, "What do you know about who feels this problem?");
    expect(a.lines.length).toBeGreaterThan(0);
    const req = answerOffline(s, "Can you check whether hospitals would pay for this?");
    expect(req.newMission?.researcherId).toBe("business");
    const redirected = addUserMission(s, req.newMission!.question, req.newMission!.researcherId);
    expect(redirected.status).toBe("researching");
    expect(nextMission(redirected)?.origin).toBe("user");
  });
});

describe("pausing, and how long is left", () => {
  it("pausing stops new missions from starting until you resume", () => {
    const s = startResearch(createSession(idea()), []);
    const paused = pauseResearch(s);
    expect(paused.paused).toBe(true);
    expect(nextMission(paused)).toBeUndefined();
    expect(progress(paused).milestone).toMatch(/Paused/);
    const resumed = resumeResearch(paused);
    expect(nextMission(resumed)?.step).toBe(0);
  });

  it("estimates time left from how long their missions actually took", () => {
    const s = startResearch(createSession(idea()), []);
    const pendingWeight = s.missions.filter((m) => m.status === "pending").reduce((n, m) => n + m.weight, 0);
    // Nothing done yet: the first guess per unit of work.
    expect(estimateRemainingMs(s, 1000, 0)).toBe(pendingWeight * 1000);
    // The scan (weight 3) took 30s: 10s per unit from now on.
    const scan = s.missions.find((m) => m.step === 0)!;
    const after = { ...s, missions: s.missions.map((m) => (m.id === scan.id ? { ...m, status: "done" as const, startedAt: 0, doneAt: 30_000 } : m)) };
    expect(estimateRemainingMs(after, 1000, 30_000)).toBe((pendingWeight - 3) * 10_000);
    expect(formatRemaining(90_000)).toBe("About 2 min left");
    expect(formatRemaining(20_000)).toBe("Less than a minute left");
    expect(estimateRemainingMs(runAll(s), 1000)).toBeNull();
  });
});

describe("the signal scan checkpoint", () => {
  it("stops after the scan so you can read it, tells you, and goes on when you say so", () => {
    const s = startResearch(createSession(idea()), []);
    const scan = nextMission(s)!;
    const after = ingestMission(markMissionRunning(s, scan.id), scan.id, runMissionOffline(s, scan));
    expect(after.paused).toBe(true);
    expect(after.pauseReason).toBe("signal_scan");
    expect(after.status).toBe("researching");
    expect(nextMission(after)).toBeUndefined();
    expect(after.chat[after.chat.length - 1].text).toMatch(/Have a read/);
    expect(progress(after).milestone).toMatch(/Signal scan done/);
    expect(estimateRemainingMs(after, 1000)).not.toBeNull();
    const note = notificationFor(s, after);
    expect(note?.content).toMatch(/signal scan is in/);
    expect(note?.link.href).toMatch(/#signal-scan$/);
    const going = resumeResearch(after);
    expect(going.pauseReason).toBeUndefined();
    expect(nextMission(going)?.step).toBe(1);
    expect(prioritiesFrom("keep going")).toEqual([]);
  });
});

describe("retrying the signal scan", () => {
  it("throws away what the scan found and runs it again, back to the same checkpoint", () => {
    const s = startResearch(createSession(idea()), []);
    const scan = nextMission(s)!;
    const out = { ...runMissionOffline(s, scan), searchIssue: "the web search took too long and timed out" };
    const after = ingestMission(markMissionRunning(s, scan.id), scan.id, out);
    expect(after.findings.some((f) => f.missionId === scan.id)).toBe(true);
    const again = retrySignalScan(after);
    expect(again.paused).toBe(false);
    expect(again.findings.some((f) => f.missionId === scan.id)).toBe(false);
    expect(again.moments.every((m) => m.findingIds.every((id) => again.findings.some((f) => f.id === id)))).toBe(true);
    const redo = again.missions.find((m) => m.id === scan.id)!;
    expect(redo.status).toBe("pending");
    expect(redo.searchIssue).toBeUndefined();
    expect(nextMission(again)?.id).toBe(scan.id);
    const back = ingestMission(markMissionRunning(again, scan.id), scan.id, runMissionOffline(again, scan));
    expect(back.pauseReason).toBe("signal_scan");
    // Only at the checkpoint.
    const going = resumeResearch(after);
    expect(retrySignalScan(going)).toBe(going);
  });
});

describe("the offline signal scan when the live one fails", () => {
  it("says why the outside world wasn't reached, and quotes the idea as plain text", () => {
    const i = idea();
    i.structure.users = "🏢 This could help **procurement teams and operations staff** at companies";
    const s = startResearch(createSession(i), []);
    const scan = nextMission(s)!;
    const out = runMissionOffline(s, scan, "the search found sources, but writing up the findings failed this time");
    const text = out.findings.map((f) => f.statement).join("\n");
    expect(text).toMatch(/writing up the findings failed/);
    expect(text).not.toMatch(/web research is off/);
    expect(text).not.toMatch(/\*\*|🏢/);
    expect(runMissionOffline(s, scan).findings[0].statement).toMatch(/web research is off/);
  });
});

describe("what a signal-scan card shows", () => {
  it("prefers a source in the person's own words, then other sources, then reasoning, and a gap last", () => {
    const f = (id: string, extra: Partial<ResearchFinding>): ResearchFinding => ({
      id, missionId: "m0", researcherId: "problem", statement: id, kind: "pattern", provenance: "ai_inference", polarity: "neutral",
      sourceIds: [], confidence: "low", relatedFindingIds: [], createdAt: 1, signal: "conversation", ...extra,
    });
    const gap = f("gap", { kind: "gap" });
    const thought = f("thought", {});
    const sourced = f("sourced", { provenance: "source", sourceIds: ["s1"] });
    const quoted = f("quoted", { provenance: "source", sourceIds: ["s1"], quote: "80% chasing people" });
    expect(bestScanFinding([gap, thought, sourced, quoted], "conversation")?.id).toBe("quoted");
    expect(bestScanFinding([gap, thought, sourced], "conversation")?.id).toBe("sourced");
    expect(bestScanFinding([gap, thought], "conversation")?.id).toBe("thought");
    expect(bestScanFinding([gap], "conversation")?.id).toBe("gap");
    expect(bestScanFinding([quoted], "tribe")).toBeUndefined();
  });
});

describe("wrapping up the research", () => {
  it("leaves out what hasn't started, completes the session, and can be marked concluded", () => {
    let s = startResearch(createSession(idea()), []);
    const scan = nextMission(s)!;
    s = resumeResearch(ingestMission(markMissionRunning(s, scan.id), scan.id, runMissionOffline(s, scan)));
    const done = wrapUpResearch(s);
    expect(done.status).toBe("complete");
    expect(done.missions.filter((m) => m.status === "pending")).toHaveLength(0);
    expect(done.missions.some((m) => m.skippedBecause === WRAPPED_UP_EARLY)).toBe(true);
    expect(done.synthesis).toBeDefined();
    expect(nextMission(done)).toBeUndefined();
    expect(markConcluded(done, true).concluded?.applied).toBe(true);
    // Keep researching after all: the wrap-up can happen again.
    expect(continueResearch(markConcluded(done, true)).concluded).toBeUndefined();
  });

  it("carries each finding's source tier, quote and all its sources into the Observatory", () => {
    let s = startResearch(createSession(idea()), []);
    const m = nextMission(s)!;
    s = ingestMission(markMissionRunning(s, m.id), m.id, {
      webResearch: true,
      sources: [
        { title: "Thread", url: "https://reddit.com/r/procurement/a", quotes: ["chasing quotes eats my week"] },
        { title: "Review", url: "https://g2.com/x", quotes: ["chasing quotes eats my week"] },
      ],
      findings: [{ researcherId: "problem", statement: "Buyers on small teams say chasing quotes eats their week", kind: "pattern", provenance: "source", polarity: "supporting", sourceIndexes: [0, 1], quote: "chasing quotes eats my week", confidence: "medium", sourceTier: "community" }],
      moments: [],
    });
    const ev = s.findings.length ? observatoryUpdate({ ...s, appliedFindingIds: [] })!.result.newEvidence[0] : undefined;
    expect(ev).toMatchObject({ sourceTier: "community", quote: "chasing quotes eats my week", source: { url: "https://reddit.com/r/procurement/a" }, moreSources: [{ url: "https://g2.com/x", title: "Review" }] });
  });
});

describe("the offline wrap-up", () => {
  it("builds before/after from the synthesis and marks assumptions a finding challenged", () => {
    const i = idea();
    let s = startResearch(createSession(i), []);
    const m = nextMission(s)!;
    s = ingestMission(markMissionRunning(s, m.id), m.id, {
      webResearch: false,
      sources: [],
      findings: [{ researcherId: "problem", statement: "Buyers may not trust automated picks at all", kind: "risk", provenance: "ai_inference", polarity: "contradictory", sourceIndexes: [], confidence: "low", challenges: "Buyers will trust automated supplier recommendations" }],
      moments: [],
    });
    const out = concludeOffline(s, ["Buyers will trust automated supplier recommendations", "Something unrelated"]);
    expect(out.before).toBe(i.structure.understanding);
    expect(out.after).toMatch(/After the research|didn't change/);
    expect(out.testedAssumptions).toEqual([expect.objectContaining({ statement: "Buyers will trust automated supplier recommendations", verdict: "challenged" })]);
    expect(out.structureUpdate).toBeUndefined();
    expect(out.newEvidence).toEqual([]);
  });
});
