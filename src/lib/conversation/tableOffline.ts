/**
 * The Investor Team without the live model: honest, archetype-true lines from
 * whoever's lane the topic is in (often just one of them, sometimes a short
 * reaction from another), a napkin of what's been tracked, and a pitch that
 * sharpens as you talk. Never a verdict, never a made-up number.
 */
import { uid, now } from "../id";
import { TEAM, TEAM_IDS, laneOf, type TeamId } from "../investorTeam";
import type { BusinessCase, ChatMessage, InvestigationResult, PitchChange, TableNote } from "../types";
import type { ConversationSuggestion, ConverseRequest, IdeaSnapshot } from "./contract";
import { NOTHING_BACKED, normalizeNotes, silenceOf, withTableNotes } from "./table";

type Beat = { face: string; text: string; note?: { kind: TableNote["kind"]; text: string } };

const BEATS: Record<TeamId, Beat[]> = {
  arjun: [
    { face: "think", text: "Let's step back for a second. What would have to be true for this to work? I'd write that down before anything else.", note: { kind: "hypothesis", text: "What has to be true for the business to work hasn't been written down yet." } },
    { face: "wry", text: "I'd separate the interesting idea from the investable business. The idea's interesting. The business still needs an argument." , note: { kind: "assumption", text: "The interesting idea is also an investable business." } },
    { face: "explain", text: "If we had to defend this tomorrow, the hardest part wouldn't be the product. It'd be why this, why now, and why you.", note: { kind: "unknown", text: "Why now: what changed that makes this possible or needed today?" } },
    { face: "crossed", text: "I've seen this pattern before: a real problem in a busy category. What stops a bigger player copying the good part?", note: { kind: "unknown", text: "What would stop a larger player copying the valuable part (defensibility)?" } },
    { face: "point", text: "Okay. Now we've got an actual business question. That's a stronger argument, but what evidence do we have for it?" },
    { face: "think", text: "Perhaps the real question isn't big or small customers. It's whether there's a segment large enough to matter but simple enough to sell into.", note: { kind: "hypothesis", text: "There's a segment large enough to matter but simple enough to sell into." } },
  ],
  leela: [
    { face: "wonder", text: "Which of these groups feels it most often, and can we actually reach them? That's where I'd look for the beachhead.", note: { kind: "hypothesis", text: "The beachhead is the segment that feels it most often and is reachable directly." } },
    { face: "shrug", text: "Okay. But how do the first hundred customers find you?", note: { kind: "unknown", text: "How the first hundred customers find it." } },
    { face: "point", text: "That sounds like a product assumption disguised as a distribution strategy. 😄", note: { kind: "assumption", text: "Customers will find and adopt it without a proven channel." } },
    { face: "explain", text: "Who actually signs the purchase order? And is that the same person who feels the pain?", note: { kind: "unknown", text: "Who buys it vs who uses it." } },
    { face: "dreamy", text: "How would a customer describe this to a friend, in one sentence? If we can't say it, we can't sell it.", note: { kind: "hypothesis", text: "A one-sentence customer description would make the pitch sellable." } },
    { face: "wonder", text: "I'd start with one narrow segment you can reach directly, and earn the right to go wider.", note: { kind: "hypothesis", text: "One narrow, directly reachable segment is the right first market." } },
  ],
  daniel: [
    { face: "think", text: "What's that number based on? We don't know it yet, so let's mark it as an assumption.", note: { kind: "financial_assumption", text: "Price and volume are unvalidated." } },
    { face: "reason", text: "At that price, how many customers do we need to cover even one salary? That's the first number I'd want.", note: { kind: "financial_assumption", text: "How many customers it takes to break even is unknown." } },
    { face: "explain", text: "You're making money per customer. Good. But how much does it cost to get one? That's the half nobody writes down.", note: { kind: "financial_assumption", text: "Customer acquisition cost is unknown." } },
    { face: "idea", text: "Simple way to start: best case, base case, downside, on one page, with every input labelled as an assumption." },
    { face: "reason", text: "And what's the economic value to the customer? If we can't put a rough number on what it saves them, pricing is guesswork.", note: { kind: "financial_assumption", text: "The economic value to the customer hasn't been sized." } },
    { face: "crossed", text: "If acquiring a customer costs twice what we're assuming, does this still work? If not, that's the risk.", note: { kind: "financial_assumption", text: "The model may break if acquisition costs twice the assumption." } },
  ],
  clara: [
    { face: "point", text: "Before we go further, what data would the system need access to? There's a legal question hiding underneath that.", note: { kind: "legal_question", text: "What data it needs access to, who owns it, and on what legal basis." } },
    { face: "sip", text: "That's something we'd need to verify for the country you start in. I wouldn't assume it's permitted.", note: { kind: "legal_question", text: "Whether this is permitted in the first market (depends on the jurisdiction)." } },
    { face: "warm", text: "This may be workable, but the operating model probably needs to change. Who's liable when it gets something wrong?", note: { kind: "legal_question", text: "Who is liable when the product gets it wrong." } },
    { face: "rest", text: "I don't think we should assume that's permitted. It's a question, not a no. But it needs a real answer." },
    { face: "delighted", text: "Good news: designing for privacy from day one is usually cheaper than retrofitting it.", note: { kind: "hypothesis", text: "Designing for privacy from the start is cheaper than retrofitting it." } },
  ],
};

/** Selling to organisations: the natural next step is who inside actually feels it (the plan emerges, never a questionnaire). */
const ORG_CUE = /\b(large companies|big companies|enterprises?|corporates?|businesses|companies|organi[sz]ations|b2b|hospitals|schools|restaurants|retailers)\b/i;
const WHO_INSIDE: Beat = { face: "explain", text: "Who inside the company actually feels the problem? And are they the ones who'd buy it?", note: { kind: "unknown", text: "Who inside the customer organisation feels the problem, and whether they're the buyer." } };

/** A short build or push from someone else at the table. */
const REACTIONS: Partial<Record<`${TeamId}>${TeamId}`, Beat>> = {
  "leela>daniel": { face: "aside", text: "Which means our margin assumptions just changed." },
  "daniel>leela": { face: "point", text: "And the price decides who you can even sell to." },
  "clara>arjun": { face: "think", text: "Fair. So the opportunity may be real, but the operating model isn't proven yet." },
  "leela>clara": { face: "point", text: "And depending on what data flows through those partnerships, we may have another issue to look at." },
  "daniel>arjun": { face: "point", text: "That's a stronger argument. What evidence do we have for it?" },
  "arjun>daniel": { face: "sip", text: "Big markets don't help much if each customer costs more than they're worth." },
  "arjun>leela": { face: "shrug", text: "Large, maybe. I'm not convinced we can reach them efficiently yet." },
  "daniel>clara": { face: "sip", text: "And compliance has a cost we haven't put in the model." },
  "leela>arjun": { face: "think", text: "Are they the buyer or the user? Those are two different pitches." },
  "clara>daniel": { face: "reason", text: "Maybe, but if a security review adds months to the sale, our payback assumptions change too." },
  "arjun>clara": { face: "sip", text: "And a bigger customer usually means security and compliance work we haven't included." },
};

const say = (id: TeamId, b: Beat): ChatMessage => ({ id: uid("m"), role: "persona", content: b.text, speaker: id, emotion: b.face, createdAt: now() });

function nickname(idea: IdeaSnapshot): string {
  const words = (idea.headline || "your idea").split(/\s+/);
  return words.length <= 7 ? words.join(" ") : `${words.slice(0, 6).join(" ")}…`;
}

const clip = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** The first version of the pitch, from the idea as it stands. */
export function seedPitch(idea: IdeaSnapshot): string {
  const what = idea.headline?.trim() || "An idea";
  const users = idea.users?.trim().replace(/[.]+$/, "");
  return users ? `${what}, for ${lower(clip(users, 80))}.` : `${what}.`;
}

/** Does `text` say something `than` doesn't (enough new words to be worth adding)? */
function saysMore(text: string | undefined, than: string | undefined): text is string {
  if (!text?.trim()) return false;
  const words = (t: string) => new Set(t.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const known = words(than ?? "");
  const mine = [...words(text)];
  return mine.filter((w) => !known.has(w)).length >= Math.max(2, mine.length * 0.4);
}

/** A sharper pitch, from what's been said and tracked (only ever what you told them), with what changed and why. */
function refinePitch(idea: IdeaSnapshot, userText: string, turn: number): PitchChange {
  const users = idea.users?.trim().replace(/[.]+$/, "");
  const problem = idea.problem?.trim().replace(/[.]+$/, "");
  const price = userText.match(/(?:[$€£₹]\s?\d[\d,.]*(?:\s?(?:\/|per|a)\s?\w+)?)|(?:\d[\d,.]*\s?(?:dollars|euros|pounds|rupees)(?:\s?(?:\/|per|a)\s?\w+)?)/i)?.[0];
  const channel = userText.match(/\b(linkedin|partners?(?:hips?)?|direct sales|word of mouth|referrals?|app stores?|resellers?|marketplaces?)\b/i)?.[0];
  const segment = userText.match(ORG_CUE)?.[0];
  const what = idea.headline?.trim() || "This";
  // Only add the problem when it says something the headline doesn't.
  const fresh = saysMore(problem, what);
  const who = segment ? lower(segment) : users ? lower(clip(users, 70)) : "";
  const base = `${what}${who ? ` for ${who}` : ""}${fresh ? `, because ${lower(clip(problem, 110))}` : ""}.`;
  if (turn < 6)
    return {
      text: base,
      changed: segment ? `Named who it's for: ${lower(segment)}` : fresh ? "Added the problem it solves" : "Said who it's for",
      why: segment ? `You said you'd sell to ${lower(segment)}` : "From your idea as you described it",
      evidence: "No evidence yet: based on what you believe",
      assumptions: [segment ? `${segment.charAt(0).toUpperCase()}${segment.slice(1)} feel this problem enough to pay` : "The people you have in mind feel this problem"],
    };
  const tail = ` First customers through ${channel ? lower(channel) : "a channel we still need to prove"}, ${price ? `at ${price} (an assumption)` : "at a price we haven't validated yet"}.`;
  return {
    text: `${base}${tail}`,
    changed: `Added how it reaches customers${price ? " and a price" : ""}`,
    why: channel || price ? `You mentioned ${[channel && lower(channel), price].filter(Boolean).join(" and ")}` : "Leela and Daniel asked how it gets to customers and what it costs",
    evidence: "No evidence yet: your channel and price are untested",
    assumptions: [channel ? `${channel} can bring in the first customers` : "A repeatable channel exists", price ? `Customers will pay ${price}` : "A price that covers the costs exists"],
  };
}

/** What you said that's worth writing down (never a fact: it's your belief or an assumption). */
function notesFromUser(text: string): { kind: TableNote["kind"]; text: string; by: string }[] {
  const out: { kind: TableNote["kind"]; text: string; by: string }[] = [];
  const quote = clip(text.trim().replace(/\s+/g, " "), 140);
  if (/(\$|€|£|₹|\b\d+\s?(k|m|%|percent)\b|\bper (month|year|user|seat)\b|\bprice\b)/i.test(text)) out.push({ kind: "financial_assumption", text: `Your number: "${quote}"`, by: "daniel" });
  else if (TEAM.clara.cues.test(text)) out.push({ kind: "legal_question", text: `To verify: "${quote}"`, by: "clara" });
  else if (/\b(everyone|always|naturally|will definitely|go viral|they'?ll (love|use|pay)|people will)\b/i.test(text)) out.push({ kind: "assumption", text: `"${quote}"`, by: "leela" });
  else if (/\b(i (think|believe|reckon|feel)|we believe|i'?m sure)\b/i.test(text)) out.push({ kind: "user_belief", text: `"${quote}"`, by: "you" });
  return out;
}

/** Who leads this turn: whoever you named, or whoever's lane it's in; otherwise Arjun, who zooms out. Never a rotation. */
function leadFor(text: string): TeamId {
  for (const id of TEAM_IDS) if (new RegExp(`\\b${id}\\b`, "i").test(text)) return id;
  return laneOf(text)[0] ?? "arjun";
}

/** Who (if anyone) adds a short build or push: the other lane in play, someone long quiet, or now and then a friend. */
function reactorFor(lead: TeamId, text: string, turn: number, messages: ChatMessage[]): TeamId | null {
  const lanes = laneOf(text).filter((id) => id !== lead);
  if (lanes.length && REACTIONS[`${lead}>${lanes[0]}`]) return lanes[0];
  const quiet = silenceOf(messages);
  const longQuiet = TEAM_IDS.filter((id) => id !== lead && quiet[id] >= 3 && REACTIONS[`${lead}>${id}`]).sort((a, b) => quiet[b] - quiet[a]);
  if (longQuiet.length) return longQuiet[0];
  // Now and then someone builds on it anyway; often nobody does.
  if (turn % 3 !== 1) return null;
  const k = (Object.keys(REACTIONS) as `${TeamId}>${TeamId}`[]).find((x) => x.startsWith(`${lead}>`));
  return k ? (k.split(">")[1] as TeamId) : null;
}

export interface TableOfflineTurn {
  messages: ChatMessage[];
  table: { notes: TableNote[]; pitch?: PitchChange };
  suggestion?: ConversationSuggestion;
}

export function tableOffline(req: ConverseRequest): TableOfflineTurn {
  const s = nickname(req.idea);
  const existing = req.table?.notes ?? [];
  if (req.action === "open") {
    return {
      messages: [
        say("arjun", { face: "wave", text: "There you are! Pull up a chair. 🌅" }),
        say("leela", { face: "laugh", text: "We've been arguing about your idea since the drinks arrived." }),
        say("arjun", { face: "explain", text: `Let's step back for a second. As a business, I think "${s}" hinges on one thing: who pays, and why now.` }),
      ],
      table: { notes: [], pitch: { text: seedPitch(req.idea), changed: "First version", why: "From your idea as you described it", evidence: "No evidence yet: based on what you believe", assumptions: [] } },
    };
  }
  if (req.action === "farewell") {
    return {
      messages: [
        say("arjun", { face: "wave", text: "Okay. I think we've actually moved this forward. 👋" }),
        say("daniel", { face: "sip", text: "Send me the numbers when you have them. Real ones." }),
        say("clara", { face: "warm", text: "And get the data question answered before you build anything. Good luck!" }),
      ],
      table: { notes: [] },
    };
  }
  const userText = [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const turn = Math.max(0, req.messages.filter((m) => m.role === "user").length - 1);
  const asked = (b: Beat) => req.messages.some((m) => m.role === "persona" && m.content === b.text);
  // Selling to organisations: who inside feels it comes first (once), then the table carries on.
  const insideFirst = ORG_CUE.test(userText) && !asked(WHO_INSIDE);
  const lead = insideFirst ? "leela" : leadFor(userText);
  const led = req.messages.filter((m) => m.role === "persona" && m.speaker === lead).length;
  const beat = insideFirst ? WHO_INSIDE : BEATS[lead][led % BEATS[lead].length];
  const lines = [say(lead, beat)];
  const reactor = reactorFor(lead, userText, turn, req.messages);
  const reaction = reactor ? REACTIONS[`${lead}>${reactor}`] : undefined;
  if (reactor && reaction) lines.push(say(reactor, reaction));

  const raw = [...notesFromUser(userText), ...(beat.note ? [{ ...beat.note, by: lead }] : [])];
  const notes = normalizeNotes(raw, { existing });
  const said = req.messages.filter((m) => m.role === "user").map((m) => m.content).join(" ");
  const refined = turn === 2 || turn === 5 ? refinePitch(req.idea, said, turn + 1) : undefined;
  const pitch = refined && refined.text !== req.table?.pitch ? refined : undefined;
  const userTurns = turn + 1;
  // A natural stopping point: the pitch was clarified a couple of turns ago, the table is repeating itself, or it's been a long sit.
  const repeating = BEATS[lead].every((b) => asked(b));
  const clarified = userTurns === 8;
  const stop = !pitch && (clarified || repeating || (userTurns >= 12 && userTurns % 4 === 0));
  const suggestion: ConversationSuggestion | undefined = stop
    ? { kind: "pause", reason: repeating ? "We're starting to repeat ourselves: a good moment to see where the business case stands." : "We've actually moved the business case forward: a good moment to wrap up." }
    : undefined;
  if (suggestion) lines.push(say("arjun", { face: "point", text: "Okay. I think we've actually moved this forward. Want to see where the business case stands?" }));
  return { messages: lines, table: { notes, ...(pitch ? { pitch } : {}) }, suggestion };
}

/** The business case, from what the table tracked (offline). */
export function tableConclude(req: ConverseRequest, personaId: string): InvestigationResult {
  const notes = req.table?.notes ?? [];
  const pitch = req.table?.pitch || seedPitch(req.idea);
  const of = (...kinds: TableNote["kind"][]) => notes.filter((n) => kinds.includes(n.kind)).map((n) => n.text);
  const talked = req.messages.some((m) => m.role === "user");
  const fin = of("financial_assumption");
  const legal = of("legal_question").map((t) => t.replace(/^To verify:\s*/i, ""));
  const assumptions = of("assumption", "user_belief");
  const unknown = of("unknown");
  const hyp = of("hypothesis");
  const sourced = notes.filter((n) => n.kind === "fact" && n.sources?.length);
  const segmentNotes = notes.filter((n) => n.by === "leela" && /segment|beachhead|inside the (customer )?organisation|buyer/i.test(n.text)).map((n) => n.text);
  const bc: BusinessCase = {
    thesis: pitch,
    targetCustomer: [req.idea.users?.trim() ? `As you describe them: ${req.idea.users.trim()}` : "Not pinned down yet", ...segmentNotes.slice(0, 1)]
      .map((x) => x.replace(/[.\s]+$/, ""))
      .join(". ") + ". Demographics and geography: unknown until the research or real conversations show them.",
    valueProposition: saysMore(req.idea.problem, req.idea.headline)
      ? `Relief from: ${lower(req.idea.problem.trim().replace(/[.]+$/, ""))} (your framing; not yet confirmed by customers).`
      : "Not articulated beyond the idea itself yet: why this customer would care is still open.",
    businessModel: fin.length ? "Paid by the customer at a price you suggested; the model is an assumption, not tested." : "Not discussed yet: how money is made is still open.",
    gtm: of("unknown").find((t) => /customers find|channel/i.test(t)) ? "Unclear how the first customers find it; no channel is proven yet." : "Not discussed yet.",
    market: { known: sourced.filter((n) => n.by !== "clara").map((n) => `${n.text} (${n.sources![0].title})`).slice(0, 3), estimates: [], unknowns: unknown.filter((t) => /market|segment|player|defensib/i.test(t)).slice(0, 3) },
    economics: fin.slice(0, 4),
    competition: unknown.find((t) => /larger player|copy/i.test(t)) ? "Alternatives weren't mapped yet; what stops a bigger player copying the good part is open." : "Alternatives (including doing nothing) weren't discussed yet.",
    legal: { constraints: sourced.filter((n) => n.by === "clara").map((n) => `${n.text} (${n.sources![0].title})`).slice(0, 3), toVerify: legal.slice(0, 4) },
    keyAssumptions: [...assumptions, ...fin].slice(0, 5),
    contradictions: [],
    biggestRisks: [legal[0] ? `A legal or regulatory question that's still open: ${lower(legal[0])}` : "", fin.length ? "Acquisition may cost more than a customer is worth." : "", "Reaching the first customers efficiently."].filter(Boolean).slice(0, 3),
    believe: sourced.length ? sourced.map((n) => n.text).slice(0, 3) : [NOTHING_BACKED],
    dontKnow: [...unknown, ...legal].slice(0, 5),
    nextExperiments: [
      fin.length ? "Put the price in front of five real buyers and see who says yes, and what they compare it with." : "",
      "Find five people in your first segment and ask how they handle this today and who decides to buy.",
      legal.length ? "Get a short, jurisdiction-specific legal read on the data question before building." : "",
      ...hyp.slice(0, 1).map((h) => `Test: ${lower(h)}`),
    ].filter(Boolean).slice(0, 4),
    pitch,
  };
  const result: InvestigationResult = {
    before: req.idea.headline ? `"${req.idea.headline}", before anyone asked how it makes money.` : "A rough idea, before anyone asked how it makes money.",
    after: talked ? `The business case for "${nickname(req.idea)}" is clearer: what it hinges on, what's assumed and what still needs checking.` : `The table didn't get far enough to move the business case.`,
    changes: talked ? ["Separated what you believe from what's assumed and what needs checking", "Started a pitch that's specific about who and why"] : [],
    newEvidence: [],
    newAssumptions: [],
    newUnknowns: [],
    resolvedUnknowns: [],
    newRisks: legal.length ? [{ statement: `Open legal / regulatory question: ${legal[0]}`, severity: "medium" }] : [],
    dimensionUpdates: talked
      ? [
          { dimension: "economics", state: "weak", note: "Discussed at the table; inputs are assumptions, not measurements." },
          ...(legal.length ? [{ dimension: "regulatory_risk" as const, state: "unknown" as const, note: "Legal questions raised; not yet verified." }] : []),
        ]
      : [],
    sources: [],
    businessCase: talked ? bc : undefined,
  };
  return withTableNotes(result, notes, personaId);
}
