/**
 * The customer panel without the live model: Mira, Asha and Rohan each on their
 * own private call, with honest, archetype-true lines. Each call only ever looks
 * at its own thread.
 */
import { uid, now } from "../id";
import { CUSTOMER_FACES } from "../buddies";
import { CUSTOMERS, isCustomerId, offlineTrio, type CustomerId } from "../customers";
import type { ChatMessage, CustomerTrio } from "../types";
import type { ConverseRequest, IdeaSnapshot } from "./contract";

type Line<Id extends CustomerId> = [keyof (typeof CUSTOMER_FACES)[Id], string];

function say<Id extends CustomerId>(id: Id, lines: Line<Id>[]): ChatMessage[] {
  return lines.map(([emotion, content]) => ({ id: uid("m"), role: "persona" as const, content, speaker: id, emotion: String(emotion), thread: id, createdAt: now() }));
}

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

function nickname(idea: IdeaSnapshot): string {
  const words = (idea.headline || "your idea").split(/\s+/);
  return words.length <= 6 ? words.join(" ") : `${words.slice(0, 5).join(" ")}…`;
}

function open(id: CustomerId, idea: IdeaSnapshot, who: CustomerTrio[CustomerId]): ChatMessage[] {
  const s = nickname(idea);
  const me = `I'm ${CUSTOMERS[id].name}, ${lowerFirst(who.role)}.`;
  if (id === "mira")
    return say("mira", [
      ["warm", `Hi! ${me} So you're working on "${s}"? I've lived with this one for a while, so I'm curious.`],
      ["doubt", "Honest first reaction: I already have something that mostly works. Why would I change?"],
    ]);
  if (id === "asha")
    return say("asha", [
      ["wink", `Hey! ${me} I saw "${s}" and okay, I'm curious.`],
      ["skeptic", "First question from me: what does the AI actually make possible that wasn't possible before?"],
    ]);
  return say("rohan", [
    ["listen", `Hello, ${me} Thanks for making the time.`],
    ["wry", "I'll be honest up front: I see a lot of pitches. Tell me what this would change for my organisation."],
  ]);
}

function reply(id: CustomerId, turn: number, who: CustomerTrio[CustomerId]): ChatMessage[] {
  if (id === "mira") {
    const beats: Line<"mira">[][] = [
      [["explain", `Right now I rely on ${lowerFirst(who.detail || "what I already have")}. It's not perfect, but I know it.`], ["think", "What would yours do that mine doesn't?"]],
      [["unconvinced", "That sounds nice, but it doesn't solve my actual problem. What annoys me is the hassle around it, not the core thing."]],
      [["doubt", "I've tried a couple of things like this already, and switching cost me more time than it saved."], ["explain", "If I move everything over, I need to know what happens when yours gets it wrong."]],
      [["delighted", "Okay, that part I'd actually like. My current setup doesn't do that."], ["think", "Would it work alongside what I already use?"]],
      [["explain", "For me the basics are table stakes: it has to be at least as easy as what I have. Clever features come after that."]],
    ];
    return say("mira", beats[turn % beats.length]);
  }
  if (id === "asha") {
    const beats: Line<"asha">[][] = [
      [["excited", "I'd try it, honestly. I try most things once."], ["think", "But what would I do in the first five minutes that makes me come back?"]],
      [["skeptic", "Okay, but that sounds a bit like putting AI on top of an existing workflow. Where's the part only this can do?"]],
      [["amazed", "Wait, THAT part is actually interesting."], ["explain", "If it did that on day one, I'd tell people about it."]],
      [["think", "Trying and paying are different, though. I'd pay if it saved me real time every week, not for a fun demo."]],
      [["explain", "Rough edges I'll forgive. Something confidently wrong, I won't. That's where I'd stop trusting it."]],
    ];
    return say("asha", beats[turn % beats.length]);
  }
  const beats: Line<"rohan">[][] = [
    [["weighing", `First thing I'd want to know is who actually uses it. Often that isn't me: ${lowerFirst(who.detail || "I own the budget, others live with the tool")}.`]],
    [["explain", "To get this approved I'd need an outcome I can put in front of finance: time saved, cost, risk reduced. And some evidence it actually happens."]],
    [["doubt", "I like it, but I couldn't buy it yet. Security and IT would want to know where the data goes, who can see it, and how it plugs into what we have."]],
    [["think", "And signing off isn't only me. Procurement, IT security, sometimes legal: any one of them can stall it for months."]],
    [["weighing", "A pilot with one team and a clear success measure is how something like this usually gets in the door."]],
  ];
  return say("rohan", beats[turn % beats.length]);
}

function farewell(id: CustomerId): ChatMessage[] {
  if (id === "mira") return say("mira", [["warm", "Good luck with it. Honestly: make switching painless and you'll have my attention."]]);
  if (id === "asha") return say("asha", [["wink", "Send me the beta link. I mean it. 😉"]]);
  return say("rohan", [["listen", "Thanks. Come back with evidence that people actually use it, and we can talk properly."]]);
}

/** One turn on one private call. */
export function customerOffline(req: ConverseRequest): ChatMessage[] {
  const id = isCustomerId(req.thread) ? req.thread : "mira";
  const who = req.customers?.[id] ?? offlineTrio(req.idea)[id];
  if (req.action === "open") return open(id, req.idea, who);
  if (req.action === "farewell") return farewell(id);
  const own = req.messages.filter((m) => m.thread === id);
  const turn = Math.max(0, own.filter((m) => m.role === "user").length - 1);
  return reply(id, turn, who);
}
