import { describe, it, expect } from "vitest";
import {
  MENTOR_AFTER_TURNS,
  shortenText,
  dueTrigger,
  ensureEmoji,
  fallbackTexts,
  hasEmoji,
  getSender,
  makeMessage,
  quickReplies,
  sanitizeMessage,
  textingSenderIds,
  threadAction,
  threadsOf,
} from "./messages";
import { makeEmptyDimensions, type ConversationRecord, type Idea, type InvestigationMessage } from "./types";

function idea(extra: Partial<Idea> = {}): Idea {
  return {
    id: "idea1",
    mode: "venture",
    status: "captured",
    rawInput: "An app that helps home cooks use up leftovers",
    structure: {
      headline: "Leftover rescue app",
      understanding: "You're exploring an app for leftovers.",
      problem: "Food gets wasted.",
      solution: "Recipe suggestions from leftovers.",
      users: "Home cooks",
      context: "",
      motivation: "",
      potentialValue: "",
      potentialMetrics: [],
      domain: "food",
    },
    dimensions: makeEmptyDimensions(),
    evidence: [],
    assumptions: [],
    unknowns: [],
    risks: [],
    conversations: [],
    experiments: [],
    journey: [],
    personasVisited: [],
    createdAt: 1,
    updatedAt: 1,
    ...extra,
  };
}

const conv = (personaId: string, ended: boolean): ConversationRecord => ({
  id: `c_${personaId}`,
  personaId,
  startedAt: 1,
  endedAt: ended ? 2 : undefined,
  messages: [],
});

function text(threadId: string, senderId: string, trigger: InvestigationMessage["context"]["trigger"], ts = 10) {
  const s = senderId === "you" ? { id: "you", name: "You", type: "you" as const } : getSender(senderId)!;
  return makeMessage({ id: "idea1" }, threadId, s, "hi", { trigger, live: false }, ts);
}

describe("when messages are due", () => {
  it("a brand-new idea: your buddies text that they're coming over", () => {
    const plan = dueTrigger(idea());
    expect(plan?.trigger).toBe("buddies_arrival");
    expect(plan?.threadId).toBe("buddies");
    expect(plan?.senderIds).toEqual(["kai", "maya"]);
  });

  it("not again once they've texted, and not if you've already had them over", () => {
    expect(dueTrigger(idea({ messages: [text("buddies", "kai", "buddies_arrival")] }))?.trigger).not.toBe("buddies_arrival");
    expect(dueTrigger(idea({ conversations: [conv("buddies", false)] }))).toBeNull();
  });

  it("after the buddies' visit, the mentor offers to meet — once", () => {
    const after = idea({ conversations: [conv("buddies", true)], messages: [text("buddies", "kai", "buddies_arrival")] });
    expect(dueTrigger(after)?.trigger).toBe("mentor_followup");
    const texted = { ...after, messages: [...after.messages!, text("mentor", "mentor", "mentor_followup")] };
    expect(dueTrigger(texted)).toBeNull();
  });

  it("you reply to the mentor → they suggest a time; not if you've already met", () => {
    const base = idea({
      conversations: [conv("buddies", true)],
      messages: [text("mentor", "mentor", "mentor_followup", 10), text("mentor", "you", "user_reply", 20)],
    });
    expect(dueTrigger(base)?.trigger).toBe("mentor_confirm");
    expect(dueTrigger({ ...base, conversations: [...base.conversations, conv("mentor", false)] })).toBeNull();
  });

  it("offers quick replies and a way to go meet them at the right moments", () => {
    const i = idea({ messages: [text("buddies", "maya", "buddies_arrival")] });
    expect(quickReplies(i, "buddies").length).toBeGreaterThan(0);
    expect(threadAction(i, "buddies")?.label).toMatch(/your place/i);
    const m = idea({ messages: [text("mentor", "mentor", "mentor_followup")] });
    expect(quickReplies(m, "mentor").length).toBeGreaterThan(0);
    expect(threadAction(m, "mentor")).toBeNull(); // agree a time first
    const confirmed = { ...m, messages: [...m.messages!, text("mentor", "you", "user_reply", 11), text("mentor", "mentor", "mentor_confirm", 12)] };
    expect(threadAction(confirmed, "mentor")?.label).toMatch(/café/i);
  });

  it("groups texts into threads with unread counts, newest thread first", () => {
    const i = idea({
      messages: [text("buddies", "kai", "buddies_arrival", 10), text("buddies", "maya", "buddies_arrival", 11), text("mentor", "mentor", "mentor_followup", 50)],
    });
    const t = threadsOf(i);
    expect(t.map((x) => x.threadId)).toEqual(["mentor", "buddies"]);
    expect(t[1].title).toBe("Kai & Maya");
    expect(t[1].unread).toBe(2);
  });
});

describe("senders come from configuration, not hard-coded UI", () => {
  it("every texting sender resolves with a name, avatar and voice", () => {
    for (const id of textingSenderIds()) {
      const s = getSender(id)!;
      expect(s.name).toBeTruthy();
      expect(s.avatar).toBeTruthy();
      expect(s.texting.length).toBeGreaterThan(10);
    }
    expect(getSender("mentor")?.type).toBe("mentor");
    expect(getSender("kai")?.type).toBe("friend");
    expect(getSender("nobody")).toBeUndefined();
  });
});

describe("generated texts are sanitised before display", () => {
  it("keeps it short: at most three bubbles, no markdown or links", () => {
    const out = sanitizeMessage('"**Read it** 👀\n\nComing over later.\n\nThird.\n\nFourth one" https://example.com')!;
    expect(out.split("\n\n")).toHaveLength(3);
    expect(out).not.toMatch(/\*\*|https?:|"/);
  });

  it("rejects anything that breaks the illusion or leaks private details", () => {
    expect(sanitizeMessage("As an AI agent, I think your idea is great")).toBeNull();
    expect(sanitizeMessage("This persona finds it interesting")).toBeNull();
    expect(sanitizeMessage("Email me at jo@example.com")).toBeNull();
    expect(sanitizeMessage("")).toBeNull();
    expect(sanitizeMessage(42)).toBeNull();
  });

  it("allows ideas that are themselves about AI", () => {
    expect(sanitizeMessage("An AI therapist? Bold. Coming over tonight 🙄")).toBeTruthy();
  });

  it("falls back to something very short and generic, turn by turn for a group", () => {
    const seq = fallbackTexts("buddies_arrival", ["kai", "maya"], 14);
    expect(seq.map((t) => t.senderId)).toEqual(["kai", "maya", "kai", "maya"]);
    expect(seq.some((t) => /this evening/.test(t.message))).toBe(true);
    for (const t of ["buddies_arrival", "mentor_followup", "mentor_confirm"] as const) {
      for (const f of fallbackTexts(t, t === "buddies_arrival" ? ["kai", "maya"] : ["mentor"], 14)) {
        expect(f.message.length).toBeLessThan(120);
        expect(sanitizeMessage(f.message)).toBe(f.message);
        expect(hasEmoji(f.message)).toBe(true);
      }
    }
    expect(fallbackTexts("buddies_arrival", ["kai", "maya"], 23).some((t) => /tomorrow/.test(t.message))).toBe(true);
  });

  it("every text carries an emoji: a bare one gets the sender's go-to", () => {
    expect(ensureEmoji("read it.", getSender("kai"))).toMatch(/🍳$/);
    expect(ensureEmoji("read it 👀", getSender("kai"))).toBe("read it 👀");
    expect(hasEmoji(ensureEmoji("Free tomorrow?", getSender("mentor")))).toBe(true);
  });
});

describe("the mentor texts while your buddies are still over", () => {
  it("after a couple of things you've said to them, not before", () => {
    const talking = (n: number): ConversationRecord => ({
      ...conv("buddies", false),
      messages: Array.from({ length: n }, (_, i) => ({ id: `u${i}`, role: "user" as const, content: "x", createdAt: i })),
    });
    const base = { messages: [text("buddies", "kai", "buddies_arrival")] };
    expect(dueTrigger(idea({ ...base, conversations: [talking(MENTOR_AFTER_TURNS - 1)] }))).toBeNull();
    expect(dueTrigger(idea({ ...base, conversations: [talking(MENTOR_AFTER_TURNS)] }))?.trigger).toBe("mentor_followup");
  });
});

describe("texts stay text-length", () => {
  it("keeps short texts as they are", () => {
    expect(shortenText("coming over tonight 🙌", 14)).toBe("coming over tonight 🙌");
  });
  it("cuts a long one back to whole sentences that fit", () => {
    const long = "Read it 👀 Bold. I have so many questions about who pays for this and how on earth it scales to real kitchens.";
    const out = shortenText(long, 14);
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(14);
    expect(out.startsWith("Read it 👀 Bold.")).toBe(true);
  });
  it("cuts a single very long sentence at the limit", () => {
    const out = shortenText("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen", 10);
    expect(out).toBe("one two three four five six seven eight nine ten…");
  });
  it("all fallbacks are within the limits", () => {
    for (const t of fallbackTexts("buddies_arrival", ["kai", "maya"], 12)) expect(t.message.split(/\s+/).length).toBeLessThanOrEqual(14);
  });
});

