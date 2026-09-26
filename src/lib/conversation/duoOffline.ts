/**
 * The Potential Cofounders without the live model: Arin and Nia on the terrace,
 * thinking it through with you. Whoever's lane it is speaks; the other one
 * builds, pushes back or changes their mind. Founder unknowns and a founder
 * thesis grow as you talk. Never a verdict, never an invented number or legal
 * answer.
 */
import { uid, now } from "../id";
import { duoLaneOf, type DuoId } from "../cofounders";
import type { ChatMessage, FounderSnapshot, FounderThesis, InvestigationResult, PitchChange, TableNote } from "../types";
import type { ConversationSuggestion, ConverseRequest, IdeaSnapshot } from "./contract";
import { DUO_ROSTER, NOTHING_BACKED, mergeUnknowns, normalizeNotes, withTableNotes } from "./table";

type RawUnknown = { question: string; why: string; evidence: string; belief: string; confidence: "low" | "some" | "fair"; changeMind: string; nextTest: string; by: string };
type Beat = { face: string; text: string; note?: { kind: TableNote["kind"]; text: string }; unknown?: Omit<RawUnknown, "by">; thesis?: FounderThesis };

const BEATS: Record<DuoId, Beat[]> = {
  arin: [
    {
      face: "idea",
      text: "Okay. What's the smallest thing we can build that gives us a real answer? Not the platform. The one piece a first customer would actually use.",
      unknown: { question: "What's the smallest version that gives a first customer real value?", why: "It decides what we build in weeks, not months.", evidence: "Not defined yet.", belief: "It's much smaller than the full idea.", confidence: "low", changeMind: "A first customer who needs the whole thing to get any value.", nextTest: "Sketch the one workflow a first customer would use, and walk three people through it." },
    },
    {
      face: "crossed",
      text: "Honest question: is AI actually necessary for version one? I'd want to know which decisions really need judgment before we automate anything.",
      unknown: { question: "Does version one actually need AI, or can it start manual?", why: "AI adds data, reliability and cost problems before we know what customers value.", evidence: "Nothing tested yet.", belief: "Parts could start manual (a concierge version).", confidence: "low", changeMind: "A first customer workflow that can't work without it.", nextTest: "Run the core step by hand for two customers and see what they actually use." },
    },
    {
      face: "think",
      text: "Where does the data come from, and what happens when it's wrong? That's the part I'd worry about technically.",
      unknown: { question: "Where does the data come from, and who owns it?", why: "If the data isn't accessible or reliable, the product doesn't work.", evidence: "Not established.", belief: "Unknown.", confidence: "low", changeMind: "A reliable source we can get access to early.", nextTest: "List every data source the MVP needs and check access with one real customer." },
    },
    {
      face: "explain",
      text: "What can we buy or integrate instead of building? I'd rather spend our weeks on the part nobody else does.",
      note: { kind: "hypothesis", text: "Most of the stack can be bought or integrated; only the core workflow needs building." },
    },
    {
      face: "sincere",
      text: "Technically, ten customers is fine. At a thousand, the manual bits and the integrations are what break first.",
      unknown: { question: "What breaks technically between 10 and 1,000 customers?", why: "It tells us which shortcuts are safe and which are dangerous debt.", evidence: "Nothing measured yet.", belief: "Manual steps and integrations break first.", confidence: "low", changeMind: "A first version that runs with almost no manual work.", nextTest: "Write down every manual step in the MVP and what it costs per customer." },
    },
    {
      face: "grin",
      text: "And I'd be careful calling it a technical moat. If there's a moat, it's probably the data or the workflow, not the code.",
      note: { kind: "assumption", text: "The defensibility is in the data or workflow, not the technology." },
    },
  ],
  nia: [
    {
      face: "idea",
      text: "Okay, but what happens when there are ten customers? Who does what when one of them signs?",
      unknown: { question: "What actually happens behind the scenes when a customer signs?", why: "It tells us how much of this is software and how much is service.", evidence: "Not mapped yet.", belief: "More manual work than we think at first.", confidence: "low", changeMind: "A customer who can get value with no hand-holding.", nextTest: "Map the first customer's journey from signing to first value, step by step." },
    },
    {
      face: "unsure",
      text: "Yeah, but there's an operational catch: if every customer needs us to check the output, we've quietly built a services business.",
      note: { kind: "assumption", text: "Customers won't need us to review or fix the output." },
    },
    {
      face: "think",
      text: "What are we actually optimising for by starting there: customer access, or operational simplicity?",
      unknown: { question: "Which geography do we start in, and what are we optimising for?", why: "It decides where we incorporate, hire and sell first.", evidence: "Not decided.", belief: "Where the first customers are reachable, not where the market looks biggest.", confidence: "low", changeMind: "Evidence that the first customers are elsewhere.", nextTest: "List where your first ten likely customers actually are." },
    },
    {
      face: "explain",
      text: "Before we pick Pvt Ltd or LLP, that's a question for Clara or a CA, not me. What I'd want to know first is where our first customers and founders are.",
      note: { kind: "legal_question", text: "Which company structure and where to incorporate (verify with Clara or a professional)." },
      unknown: { question: "What company do we set up, and where?", why: "Structure affects equity, fundraising, hiring and tax.", evidence: "Nothing established; needs professional advice.", belief: "Depends on where founders and first customers are.", confidence: "low", changeMind: "Advice from a lawyer or CA for our actual situation.", nextTest: "Book a short call with a startup lawyer or CA once the first geography is clear." },
    },
    {
      face: "dreamy",
      text: "And if we're doing this together, we should talk about who owns what, and vesting, early. It's easy now and painful later.",
      unknown: { question: "How would the founders split ownership and responsibilities?", why: "Misaligned expectations are what break founding teams.", evidence: "Not discussed.", belief: "Arin owns the product and tech, Nia operations, you the customer and vision.", confidence: "low", changeMind: "Different time commitments or roles than assumed.", nextTest: "Write down each founder's role, time commitment and what they expect, and compare." },
    },
    {
      face: "idea",
      text: "Then what changes at a hundred customers? That's usually when support and onboarding need a real person.",
      note: { kind: "hypothesis", text: "The first operations hire is needed around a hundred customers (support and onboarding)." },
    },
  ],
};

/** The other one builds on it, pushes back, or changes their mind. */
const REACTIONS: Partial<Record<`${DuoId}>${DuoId}`, Beat[]>> = {
  "arin>nia": [
    { face: "unsure", text: "Technically that's easy. Running it isn't. Who looks after it on a Monday morning?" },
    { face: "explain", text: "Then our first version needs to be designed around learning that workflow, not pretending it's automated from day one." },
    { face: "delighted", text: "Okay, if that's true, the business gets much simpler." },
    { face: "amazed", text: "Oh. I hadn't thought about it that way. That moves the hard part to operations." },
    { face: "laugh", text: "Ha! Every engineer says 'it's just a small script'. Who runs the script?" },
  ],
  "nia>arin": [
    { face: "surprised", text: "Wait, and that changes some of our data and infrastructure assumptions too." },
    { face: "wink", text: "Yeah. Actually, I think Nia's right here." },
    { face: "crossed", text: "Hang on, if we do that, we're creating a completely different business." },
    { face: "laugh", text: "Ha, you just described my last startup. Okay, keep going." },
  ],
};

/** "Automate everything with AI": the debate the spec calls for. */
const COMPANY = /\b(pvt|private limited|llp|llc|incorporat\w*|corporation|entity)\b/i;
const AUTOMATE = /\b(automat\w*|ai (does|will do|handles)|whole (process|thing)|end.to.end|fully)\b/i;

const say = (id: DuoId, b: Beat): ChatMessage => ({ id: uid("m"), role: "persona", content: b.text, speaker: id, emotion: b.face, createdAt: now() });
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const clip = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);

function nickname(idea: IdeaSnapshot): string {
  const words = (idea.headline || "your idea").split(/\s+/);
  return words.length <= 7 ? words.join(" ") : `${words.slice(0, 6).join(" ")}…`;
}

export function seedThesis(idea: IdeaSnapshot): string {
  const what = idea.headline?.trim() || "An idea";
  const users = idea.users?.trim().replace(/[.]+$/, "");
  return users ? `${what}, for ${lower(clip(users, 80))}.` : `${what}.`;
}

/** What you said that's worth writing down (never a fact). */
function notesFromUser(text: string): { kind: TableNote["kind"]; text: string; by: string }[] {
  const q = clip(text.trim().replace(/\s+/g, " "), 140);
  if (/\b(pvt|private limited|llp|llc|incorporat\w*|corporation|entity|tax|gst|vat|payroll)\b/i.test(text)) return [{ kind: "legal_question", text: `To verify with Clara or a professional: "${q}"`, by: "nia" }];
  if (/(\$|€|£|₹|\b\d+\s?(k|m|%)\b|\bcost|\bprice\b)/i.test(text)) return [{ kind: "financial_assumption", text: `Your number: "${q}"`, by: "nia" }];
  if (/\b(i (think|believe|reckon)|we'?ll|we will|we can)\b/i.test(text)) return [{ kind: "user_belief", text: `"${q}"`, by: "you" }];
  return [];
}

/** What you said that fills in the founder thesis (only what you said, labelled as yours). */
function thesisFromUser(text: string): FounderThesis {
  const out: FounderThesis = {};
  // A question isn't a position: only statements fill in the thesis.
  const statement = !/\?\s*$/.test(text.trim());
  const geo = text.match(/\b(india|the us|usa|united states|uk|europe|singapore|uae|germany|canada|australia)\b/i)?.[0];
  if (geo) out.geography = `${geo.replace(/^the /i, "")} (${statement ? "your suggestion" : "you raised it"}; why there is still open)`;
  if (statement && /\b(mvp|first version|smallest|prototype|pilot)\b/i.test(text)) out.mvp = `As you put it: "${clip(text.trim(), 60)}"`;
  if (AUTOMATE.test(text)) out.howItWorks = "Automation-heavy, as you see it; which steps need judgment is still open.";
  if (statement && /\b(hire|hiring|team|engineer|developer)\b/i.test(text)) out.team = `As you put it: "${clip(text.trim(), 60)}"`;
  if (/\b(pvt|private limited|llp|llc|incorporat\w*|corporation|entity)\b/i.test(text)) out.company = `To investigate with Clara or a professional (you raised: "${clip(text.trim(), 50)}")`;
  return out;
}

function leadFor(text: string): DuoId {
  if (/\barin\b/i.test(text)) return "arin";
  if (/\bnia\b/i.test(text)) return "nia";
  if (AUTOMATE.test(text)) return "arin";
  return duoLaneOf(text)[0] ?? (/\b(build|product|feature|app)\b/i.test(text) ? "arin" : "nia");
}

export interface DuoOfflineTurn {
  messages: ChatMessage[];
  table: { notes: TableNote[]; pitch?: PitchChange; unknowns?: ReturnType<typeof mergeUnknowns>["changed"]; thesis?: FounderThesis };
  suggestion?: ConversationSuggestion;
}

export function duoOffline(req: ConverseRequest): DuoOfflineTurn {
  const s = nickname(req.idea);
  const existing = req.table?.notes ?? [];
  const open = req.table?.unknowns ?? [];
  if (req.action === "open") {
    const seed = mergeUnknowns(open, [
      { ...BEATS.arin[0].unknown!, by: "arin" },
      { ...BEATS.nia[0].unknown!, by: "nia" },
      ...(req.idea.openUnknowns[0] ? [{ question: req.idea.openUnknowns[0], why: "Still open from the investigation.", evidence: "Open in your Observatory.", belief: "Unknown.", confidence: "low" as const, changeMind: "", nextTest: "", by: "nia" }] : []),
    ]);
    return {
      messages: [
        say("nia", { face: "delighted", text: "Hey! We brought something to drink. 🍷 Scoot over." }),
        say("arin", { face: "grin", text: `We've read everything so far on "${s}". The question for us isn't whether it's interesting anymore.` }),
        say("nia", { face: "idea", text: "It's what we'd still need to figure out before the three of us actually commit to building it." }),
      ],
      table: {
        notes: [],
        pitch: { text: seedThesis(req.idea), changed: "First version", why: "From what we know so far", evidence: "No evidence yet: based on what you believe", assumptions: [] },
        unknowns: seed.changed,
        thesis: { building: req.idea.headline || undefined, forWhom: req.idea.users ? `As you describe them: ${req.idea.users}` : undefined },
      },
    };
  }
  if (req.action === "farewell") {
    return {
      messages: [
        say("arin", { face: "sincere", text: "Honestly, I'd want to prove the smallest version first. Then we talk again. 👋" }),
        say("nia", { face: "wink", text: "And let's write down who owns what before it gets awkward. Good night!" }),
      ],
      table: { notes: [] },
    };
  }
  const userText = [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const turn = Math.max(0, req.messages.filter((m) => m.role === "user").length - 1);
  const asked = (b: Beat) => req.messages.some((m) => m.role === "persona" && m.content === b.text);
  const lead = leadFor(userText);
  const other: DuoId = lead === "arin" ? "nia" : "arin";
  // A beat that's about what you just said comes first (company talk → Nia's "that's one for Clara or a CA").
  const fresh = BEATS[lead].filter((b) => !asked(b));
  const next =
    (COMPANY.test(userText) && fresh.find((b) => b.note?.kind === "legal_question")) ||
    (AUTOMATE.test(userText) && fresh.find((b) => /\bAI\b/.test(b.text))) ||
    fresh[0] ||
    BEATS[lead][turn % BEATS[lead].length];
  const lines = [say(lead, next)];

  // The other one comes in when it crosses into their lane, when they'd push back, or now and then.
  const automate = AUTOMATE.test(userText);
  const crosses = duoLaneOf(userText).includes(other);
  if (automate && lead === "arin") {
    lines.push(say("nia", REACTIONS["arin>nia"]![0]));
    lines.push(say("arin", { face: "sheepish", text: "Okay, okay. We could automate the review over time, once we know which calls need judgment." }));
  } else if (crosses || turn % 2 === 1) {
    const pool = REACTIONS[`${lead}>${other}`] ?? [];
    const r = pool.find((b) => !asked(b)) ?? pool[turn % Math.max(1, pool.length)];
    if (r) lines.push(say(other, r));
  }
  // Memory: once the smallest version has come up, Nia changes her mind about the ops team.
  const narrowed = req.messages.some((m) => m.content === BEATS.arin[0].text) && lead === "nia";
  const changedMind: Beat = { face: "giggle", text: "Okay, I'll admit it: earlier I assumed we'd need a big operations team. If the first version really is that small, I've changed my mind: it's the three of us for a while." };
  if (narrowed && !asked(changedMind) && lines.length < 3) lines.push(say("nia", changedMind));

  const notes = normalizeNotes([...notesFromUser(userText), ...(next.note ? [{ ...next.note, by: lead }] : [])], { existing, ids: DUO_ROSTER.ids });
  const merged = mergeUnknowns(open, next.unknown ? [{ ...next.unknown, by: lead }] : []);
  const thesis = { ...thesisFromUser(userText), ...(next.thesis ?? {}) };

  // The founder thesis one-liner sharpens as the smallest version and the operating model come into view.
  const said = req.messages.filter((m) => m.role === "user").map((m) => m.content).join(" ");
  let pitch: PitchChange | undefined;
  if (turn === 2) {
    pitch = {
      text: `${seedThesis(req.idea).replace(/\.$/, "")}, starting with the smallest version a first customer would use${AUTOMATE.test(said) ? ", with the judgment calls done by hand at first" : ""}.`,
      changed: "Narrowed to the smallest useful version",
      why: "Arin asked what a first customer actually needs; Nia asked what happens behind the scenes",
      evidence: "No evidence yet: based on what you believe",
      assumptions: ["A small first version gives a customer real value"],
    };
  }
  const userTurns = turn + 1;
  const repeating = BEATS[lead].every((b) => asked(b));
  const stop = !pitch && (userTurns === 7 || repeating || (userTurns >= 10 && userTurns % 3 === 0));
  const suggestion: ConversationSuggestion | undefined = stop
    ? { kind: "pause", reason: repeating ? "We're starting to repeat ourselves: a good moment to see where we stand." : "We know what we'd need to prove first: a good moment to see where we stand." }
    : undefined;
  if (suggestion) lines.push(say("nia", { face: "dreamy", text: "Okay, I think we know what we'd need to prove first. Want to see where we stand?" }));
  return {
    messages: lines.slice(0, 4),
    table: {
      notes,
      ...(pitch && pitch.text !== req.table?.pitch ? { pitch } : {}),
      ...(merged.changed.length ? { unknowns: merged.changed } : {}),
      ...(Object.keys(thesis).length ? { thesis } : {}),
    },
    suggestion,
  };
}

/** The Founder Readiness Snapshot, from what was tracked (offline). */
export function duoConclude(req: ConverseRequest, personaId: string): InvestigationResult {
  const notes = req.table?.notes ?? [];
  const unknowns = (req.table?.unknowns ?? []).filter((u) => u.status === "open");
  const thesis = req.table?.thesis ?? {};
  const pitch = req.table?.pitch || seedThesis(req.idea);
  const talked = req.messages.some((m) => m.role === "user");
  const of = (...kinds: TableNote["kind"][]) => notes.filter((n) => kinds.includes(n.kind)).map((n) => n.text);
  const sourced = notes.filter((n) => n.kind === "fact" && n.sources?.length).map((n) => n.text);
  const snap: FounderSnapshot = {
    building: thesis.building || req.idea.headline || "Not pinned down yet.",
    forWhom: thesis.forWhom || (req.idea.users ? `As you describe them: ${req.idea.users}` : "Not pinned down yet."),
    smallestVersion: thesis.mvp || "The one workflow a first customer would actually use, possibly done by hand at first. Not defined in detail yet.",
    howBuild: thesis.tech || "Buy or integrate what exists; build only the core workflow; keep judgment calls manual until we know which ones matter.",
    howOperate: thesis.operating || "Not mapped yet: what happens between a customer signing and getting value is the first thing to write down.",
    companySetup: of("legal_question").length ? of("legal_question").slice(0, 4) : ["Structure and where to incorporate: verify with Clara or a professional once the first geography is clear."],
    team: thesis.team || "The three founders at first; the first hires depend on what breaks first.",
    responsibilities: thesis.responsibilities || "Arin: product and technology. Nia: operations and company. You: customers and the vision. Not agreed yet.",
    couldBreak: ["Manual work per customer that doesn't shrink as you grow", "Data access or reliability", "Support and onboarding at around a hundred customers"],
    believe: sourced.length ? sourced.slice(0, 3) : [NOTHING_BACKED],
    dontKnow: unknowns.map((u) => u.question).slice(0, 5),
    changeMind: unknowns.map((u) => u.changeMind).filter(Boolean).slice(0, 3),
    proveNext: unknowns.map((u) => u.nextTest).filter(Boolean).slice(0, 5),
    nextExperiment: unknowns.find((u) => u.nextTest)?.nextTest || "Run the core step by hand for two real customers this week and write down every step it took.",
    thesis: pitch,
  };
  if (snap.proveNext.length < 3) snap.proveNext.push(...["That a first customer gets value from the smallest version", "Who does what, and how much manual work each customer takes", "Where the first customers are (and so where to start)"].slice(0, 3 - snap.proveNext.length));
  const result: InvestigationResult = {
    before: req.idea.headline ? `"${req.idea.headline}", before anyone asked what it would take to build and run.` : "A rough idea, before anyone asked what it would take to build and run.",
    after: talked ? `What building "${nickname(req.idea)}" would actually take is clearer: the smallest version, how it would run, and what's left to prove.` : "The terrace didn't get far enough to change much.",
    changes: talked ? ["Named the smallest version worth building", "Separated what's buildable from what has to be run by people", "Listed the founder unknowns and how to test them"] : [],
    newEvidence: [],
    newAssumptions: [],
    newUnknowns: unknowns.map((u) => u.question).slice(0, 6),
    resolvedUnknowns: [],
    newRisks: [],
    dimensionUpdates: talked ? [{ dimension: "technical_feasibility", state: "weak", note: "Talked through with potential cofounders; nothing built or tested yet." }] : [],
    sources: [],
    founderSnapshot: talked ? snap : undefined,
  };
  return withTableNotes(result, notes, personaId, DUO_ROSTER);
}
