"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BackLink } from "@/components/atoms";
import { Nex } from "@/components/Companion";
import { BeforeAfter } from "@/components/BeforeAfter";
import { ArrivalScene, FarewellScene } from "@/components/ConversationExperience";
import { Inline, prefersReducedMotion } from "@/components/ChatBits";
import { ObservatoryPhone } from "@/components/ObservatoryPhone";
import { useIdeaStore } from "@/lib/store";
import { converse, pickCustomers } from "@/lib/client";
import { ideaToSnapshot } from "@/lib/conversation/contract";
import { recommendNext } from "@/lib/recommend";
import { buddySprite, CAST_BY_ID } from "@/lib/buddies";
import { CUSTOMERS, CUSTOMER_IDS, offlineTrio, type CustomerId } from "@/lib/customers";
import { nexNotePose } from "@/lib/nex";
import { token } from "@/lib/palette";
import { uid, now } from "@/lib/id";
import { callName, type PersonaDefinition } from "@/lib/personas";
import type { ChatMessage, CustomerTrio, Idea, InvestigationResult } from "@/lib/types";
import { setUsageTag } from "@/lib/usageTags";

/**
 * The Customer Trio: three PRIVATE video calls, open side by side on one
 * screen. Mira, Asha and Rohan can't see or hear each other: each call has its
 * own transcript, its own state and its own context, and each request to the
 * model carries only that call's lines. You talk to whoever's in focus, or ask
 * all three the same thing (three separate private questions).
 */

type CallState = "connecting" | "idle" | "thinking" | "speaking";

const ROOMS: Record<CustomerId, string> = {
  mira: "/customers/rooms/mira.webp",
  asha: "/customers/rooms/asha.webp",
  rohan: "/customers/rooms/rohan.webp",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const speakDelay = (text: string) => (prefersReducedMotion() ? 0 : Math.min(2600, 500 + text.length * 16));

function findOpenConversation(idea: Idea, persona: PersonaDefinition) {
  const ids = [persona.id, ...(persona.aliases ?? [])];
  return idea.conversations.find((c) => ids.includes(c.personaId) && !c.endedAt && c.messages.length > 0);
}

const sysLine = (content: string, thread: CustomerId): ChatMessage => ({ id: uid("m"), role: "system", content, thread, createdAt: now() });

export function CustomerPanel({ idea, persona }: { idea: Idea; persona: PersonaDefinition }) {
  const startConversation = useIdeaStore((s) => s.startConversation);
  const appendMessages = useIdeaStore((s) => s.appendMessages);
  const concludeConversation = useIdeaStore((s) => s.concludeConversation);
  const setConversationCustomers = useIdeaStore((s) => s.setConversationCustomers);
  const markThreadRead = useIdeaStore((s) => s.markThreadRead);

  const env = persona.environment;
  const open = findOpenConversation(idea, persona);
  const [convId, setConvId] = useState<string | null>(open?.id ?? null);
  const convRef = useRef<string | null>(open?.id ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>(open?.messages ?? []);
  const messagesRef = useRef<ChatMessage[]>(open?.messages ?? []);
  const [customers, setCustomers] = useState<CustomerTrio | null>(open?.customers ?? null);
  const customersRef = useRef<CustomerTrio | null>(open?.customers ?? null);
  const [focus, setFocus] = useState<CustomerId>("mira");
  const [state, setState] = useState<Record<CustomerId, CallState>>(() => {
    const has = (id: CustomerId) => (open?.messages ?? []).some((m) => m.thread === id);
    return { mira: has("mira") ? "idle" : "connecting", asha: has("asha") ? "idle" : "connecting", rohan: has("rohan") ? "idle" : "connecting" };
  });
  const [inputs, setInputs] = useState<Record<CustomerId, string>>({ mira: "", asha: "", rohan: "" });
  const [allText, setAllText] = useState("");
  const [notices, setNotices] = useState<string[]>([]);
  const [arrived, setArrived] = useState(() => !env.arrival || Boolean(open));
  const [leaving, setLeaving] = useState<"no" | "saying" | "scene">("no");
  const [result, setResult] = useState<InvestigationResult | null>(null);
  const [writing, setWriting] = useState(false);
  const [applied, setApplied] = useState(false);
  const [discarded, setDiscarded] = useState(false);

  // Each call gets everything established in the investigation (never another call's lines).
  const base = useMemo(() => ideaToSnapshot(idea, { withKnowledge: true }), [idea]);
  const baseRef = useRef(base);
  baseRef.current = base;
  const usageTag = (sessionId: string | null) => ({ ideaId: idea.id, ideaTitle: idea.structure.headline, sessionId: sessionId ?? undefined, persona: persona.id });
  useEffect(() => {
    setUsageTag(usageTag(convId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea.id, convId]);
  useEffect(() => {
    if (arrived) markThreadRead(idea.id, persona.id);
  }, [arrived, idea.id, persona.id, markThreadRead]);

  function commit(newMsgs: ChatMessage[]) {
    if (!newMsgs.length) return;
    messagesRef.current = [...messagesRef.current, ...newMsgs];
    setMessages(messagesRef.current);
    if (convRef.current) appendMessages(idea.id, convRef.current, newMsgs);
  }
  const setCall = (id: CustomerId, s: CallState) => setState((prev) => ({ ...prev, [id]: s }));

  /** One turn on one private call: only that call's own lines go out. */
  async function request(id: CustomerId, action: "open" | "reply" | "farewell") {
    setCall(id, "thinking");
    try {
      const res = await converse(
        {
          action,
          personaId: persona.id,
          idea: baseRef.current,
          messages: messagesRef.current.filter((m) => m.thread === id),
          thread: id,
          customers: customersRef.current ?? undefined,
        },
        usageTag(convRef.current),
      );
      if (res.notices?.length) setNotices((n) => [...new Set([...n, ...res.notices!])]);
      const lines = (res.messages ?? []).map((m) => ({ ...m, thread: id, speaker: m.role === "persona" ? (m.speaker ?? id) : m.speaker }));
      setCall(id, "speaking");
      for (const l of lines) {
        await sleep(speakDelay(l.content));
        commit([l]);
      }
    } catch {
      commit([sysLine("The line dropped for a second. Say that again?", id)]);
    } finally {
      setCall(id, "idle");
    }
  }

  // Seed: pick up the open calls, or dial all three.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || open) return;
    started.current = true;
    const id = startConversation(idea.id, persona.id);
    convRef.current = id;
    setConvId(id);
    void (async () => {
      const trio = (await pickCustomers(base, usageTag(id))) ?? offlineTrio(base);
      customersRef.current = trio;
      setCustomers(trio);
      setConversationCustomers(idea.id, id, trio);
      await Promise.all(CUSTOMER_IDS.map((c) => request(c, "open")));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function say(id: CustomerId, text: string) {
    commit([{ id: uid("m"), role: "user", content: text, thread: id, createdAt: now() }]);
    return request(id, "reply");
  }

  function send(id: CustomerId) {
    const text = inputs[id].trim();
    if (!text || state[id] !== "idle" || leaving !== "no") return;
    setInputs((p) => ({ ...p, [id]: "" }));
    void say(id, text);
  }

  /** The same question, asked three times in three private calls. */
  function askAll() {
    const text = allText.trim();
    if (!text || leaving !== "no") return;
    const ready = CUSTOMER_IDS.filter((id) => state[id] === "idle");
    if (!ready.length) return;
    setAllText("");
    void Promise.all(ready.map((id) => say(id, text)));
  }

  const talked = (id: CustomerId) => messages.some((m) => m.thread === id && m.role === "user");
  const anyTalked = CUSTOMER_IDS.some(talked);
  const anyBusy = CUSTOMER_IDS.some((id) => state[id] === "thinking" || state[id] === "speaking");

  // Ending: thank each of them on their own call, hear their goodbyes, then the empty rooms.
  const farewell = env.farewell;
  const farewellFrom = useRef(0);
  async function endCalls() {
    if (!farewell || leaving !== "no") return;
    setLeaving("saying");
    farewellFrom.current = messagesRef.current.length;
    const live = CUSTOMER_IDS.filter((id) => messagesRef.current.some((m) => m.thread === id && m.role === "persona"));
    commit(live.map((id) => ({ id: uid("m"), role: "user" as const, content: farewell.userLine, thread: id, createdAt: now() })));
    await Promise.all(live.map((id) => request(id, "farewell")));
    await sleep(prefersReducedMotion() ? 0 : 1800);
    setLeaving("scene");
  }

  async function wrapUp() {
    if (writing) return;
    setWriting(true);
    try {
      const res = await converse(
        { action: "conclude", personaId: persona.id, idea: baseRef.current, messages: messagesRef.current, customers: customersRef.current ?? undefined },
        usageTag(convRef.current),
      );
      setResult(res.result ?? null);
    } catch {
      setResult(null);
    } finally {
      setWriting(false);
    }
  }

  function applyResult() {
    if (!result || !convRef.current) return;
    concludeConversation(idea.id, convRef.current, persona.id, result);
    setResult(null);
    setApplied(true);
  }

  const rec = applied ? recommendNext(useIdeaStore.getState().ideas[idea.id] ?? idea) : null;
  const lastLine = [...messages].reverse().find((m) => m.role === "persona");

  const nextUp = (
    <div className="mt-4 flex flex-wrap gap-3">
      {rec && (
        <Link href={`/idea/${idea.id}/talk/${rec.primary.id}`} className="btn-primary">
          {rec.primary.emoji} Talk to {callName(rec.primary)}
        </Link>
      )}
      <Link href={`/idea/${idea.id}`} className="btn-ghost">
        Back to the Observatory
      </Link>
    </div>
  );
  const leftAndDone = leaving === "scene" && !result && (applied || discarded);

  return (
    <main className="relative min-h-dvh text-paper" style={{ background: env.gradient }}>
      <div className="relative z-10 mx-auto max-w-7xl px-4 pb-10 pt-4 sm:px-6">
        {/* header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-block rounded-full bg-paper/90 pr-3 text-ink shadow-card">
            <BackLink href={`/idea/${idea.id}`}>Observatory</BackLink>
          </div>
          <div className="flex items-center gap-1.5 rounded-full bg-white/10 py-1 pl-1 pr-3 text-xs text-paper/75">
            <Nex size={28} emotion={nexNotePose(lastLine?.emotion, lastLine?.id ?? "", anyBusy)} float={false} />
            Nex is taking notes <span aria-hidden>📝</span>
          </div>
        </div>
        <div className="mt-3">
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Your customer calls</h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-paper/70">
            <span aria-hidden>🔒</span>
            Three private calls. Mira, Asha and Rohan can&apos;t see or hear each other.
          </p>
        </div>
        {notices.length > 0 && (
          <div className="mt-3 rounded-xl border border-white/15 bg-white/5 p-3 text-sm text-paper/80">
            {notices.map((n, i) => (
              <p key={i}>🛈 {n}</p>
            ))}
          </div>
        )}

        {/* phone: pick whose call is in front */}
        <div role="tablist" aria-label="Your three calls" className="mt-4 grid grid-cols-3 gap-2 lg:hidden">
          {CUSTOMER_IDS.map((id) => (
            <SwitchChip key={id} id={id} state={state[id]} active={focus === id} onClick={() => setFocus(id)} messages={messages} />
          ))}
        </div>

        {/* the three calls */}
        <div
          className="mt-3 grid items-start gap-3 lg:mt-5 lg:[grid-template-columns:var(--cols)]"
          style={{ ["--cols" as string]: CUSTOMER_IDS.map((id) => (id === focus ? "1.45fr" : "1fr")).join(" ") }}
        >
            {CUSTOMER_IDS.map((id) => (
              <CallCard
                key={id}
                id={id}
                who={customers?.[id]}
                thread={messages.filter((m) => m.thread === id)}
                state={state[id]}
                focused={focus === id}
                onFocus={() => setFocus(id)}
                input={inputs[id]}
                onInput={(t) => setInputs((p) => ({ ...p, [id]: t }))}
                onSend={() => send(id)}
                disabled={leaving !== "no" || applied}
              />
            ))}
        </div>

        {/* ask all three, privately */}
        {!applied && leaving === "no" && (
          <div className="mt-4 rounded-2xl border border-white/15 bg-charcoal-light/90 p-3">
            <label htmlFor="ask-all" className="block px-1 text-xs text-paper/45">
              <span className="font-semibold uppercase tracking-wide text-paper/60">
                <span aria-hidden>🔒</span> Ask all three, separately
              </span>{" "}
              · each hears it on their own call, never the others&apos; answers
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <textarea
                id="ask-all"
                value={allText}
                onChange={(e) => setAllText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    askAll();
                  }
                }}
                rows={1}
                placeholder="e.g. What do you use for this today?"
                className="min-w-0 flex-1 resize-none rounded-xl bg-white/5 p-2.5 text-paper outline-none placeholder:text-paper/35 focus:ring-2 focus:ring-indigo"
              />
              <button onClick={askAll} disabled={!allText.trim() || CUSTOMER_IDS.every((id) => state[id] !== "idle")} className="btn-primary !py-2">
                Ask each privately
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
              {farewell && (
                <button onClick={() => void endCalls()} disabled={!anyTalked || anyBusy} className="btn !py-2 border border-coral/50 bg-coral/20 text-paper hover:bg-coral/30">
                  {farewell.button}
                </button>
              )}
              <button onClick={() => void wrapUp()} disabled={!anyTalked || anyBusy || writing} className="btn !py-2 text-paper/75 hover:bg-white/10">
                {writing ? "Nex is writing up what changed…" : "Wrap up & see what changed"}
              </button>
              {!anyTalked && <p className="text-xs text-paper/50">Talk to at least one of them first.</p>}
            </div>
          </div>
        )}

        {applied && leaving === "no" && (
          <div className="card mt-4 animate-risein p-6 text-ink">
            <p className="label-eyebrow">Your idea evolved</p>
            <h2 className="mt-1 font-display text-2xl font-semibold">Where to next?</h2>
            {rec && (
              <p className="mt-1 text-navy/70">
                The biggest remaining uncertainty is <span className="font-medium text-ink">{rec.uncertaintyLabel.toLowerCase()}</span>. {rec.reason}
              </p>
            )}
            {nextUp}
          </div>
        )}
      </div>

      {arrived && <ObservatoryPhone idea={idea} variant="pocket" />}
      {!arrived && env.arrival && <ArrivalScene arrival={env.arrival} onEnter={() => setArrived(true)} />}
      {leaving === "scene" && farewell && (
        <FarewellScene
          farewell={farewell}
          goodbyes={messages.slice(farewellFrom.current).filter((m) => m.role === "persona")}
          busy={writing}
          onContinue={() => void wrapUp()}
          after={
            leftAndDone ? (
              <div className="mx-auto max-w-md animate-risein rounded-3xl bg-paper/95 p-6 text-left text-ink shadow-lift">
                <p className="label-eyebrow">{applied ? "Your idea evolved" : "Nothing saved"}</p>
                <h2 className="mt-1 font-display text-2xl font-semibold">Where to next?</h2>
                <p className="mt-1 text-sm text-navy/70">
                  {applied && rec ? (
                    <>
                      The biggest remaining uncertainty is <span className="font-medium text-ink">{rec.uncertaintyLabel.toLowerCase()}</span>. {rec.reason}
                    </>
                  ) : (
                    "Nothing from these calls was saved to your idea."
                  )}
                </p>
                {nextUp}
              </div>
            ) : undefined
          }
        />
      )}
      {result && (
        <BeforeAfter
          result={result}
          personaName="the customer trio"
          onApply={applyResult}
          discardLabel={leaving !== "no" ? "Not now, don't update" : "Keep talking"}
          onDiscard={() => {
            setResult(null);
            if (leaving !== "no") setDiscarded(true);
          }}
        />
      )}
    </main>
  );
}

/** Whose face shows on a call right now. */
function faceFor(id: CustomerId, thread: ChatMessage[], state: CallState): string {
  const moods = CAST_BY_ID[id].moods;
  if (state === "thinking") return moods.pondering;
  const last = [...thread].reverse().find((m) => m.role === "persona");
  return last?.emotion ?? moods.greeting;
}

function StatusDot({ state }: { state: CallState }) {
  const label = state === "connecting" ? "Connecting…" : state === "thinking" ? "Thinking…" : state === "speaking" ? "Speaking" : "On the call";
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
      <span
        aria-hidden
        className={`h-2 w-2 rounded-full ${state === "speaking" ? "animate-pulse bg-[#4ADE80]" : state === "idle" ? "bg-[#4ADE80]/70" : "animate-pulse bg-amber"}`}
      />
      {label}
    </span>
  );
}

function SwitchChip({ id, state, active, onClick, messages }: { id: CustomerId; state: CallState; active: boolean; onClick: () => void; messages: ChatMessage[] }) {
  const c = CAST_BY_ID[id];
  const t = token(c.token);
  const face = faceFor(id, messages.filter((m) => m.thread === id), state);
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex items-center gap-2 rounded-2xl border p-1.5 pr-2 text-left transition-colors ${active ? "border-white/40 bg-white/15" : "border-white/10 bg-white/5"}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={buddySprite(id, face)} alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover object-top" style={{ boxShadow: active ? `0 0 0 2px ${t.base}` : undefined }} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{c.name}</span>
        <span className="block truncate text-[10px] text-paper/60">{state === "idle" ? (active ? "talking with you" : "on hold") : state === "connecting" ? "connecting" : state}</span>
      </span>
    </button>
  );
}

function CallCard({
  id,
  who,
  thread,
  state,
  focused,
  onFocus,
  input,
  onInput,
  onSend,
  disabled,
}: {
  id: CustomerId;
  who?: CustomerTrio[CustomerId];
  thread: ChatMessage[];
  state: CallState;
  focused: boolean;
  onFocus: () => void;
  input: string;
  onInput: (t: string) => void;
  onSend: () => void;
  disabled: boolean;
}) {
  const a = CUSTOMERS[id];
  const t = token(CAST_BY_ID[id].token);
  const face = faceFor(id, thread, state);
  const lastTheirs = [...thread].reverse().find((m) => m.role === "persona" || m.role === "system");
  const [more, setMore] = useState(false);
  const scroll = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: "smooth" });
  }, [thread.length, state, focused]);
  const identity = who?.role ? `${who.role}${who.situation ? ` · ${who.situation}` : ""}` : "";
  // The portrait fades into the room at its edges, like someone framed on a video call.
  const fade = "linear-gradient(to right, transparent 0%, black 16%, black 84%, transparent 100%)";

  return (
    <section
      aria-label={`Private call with ${a.name}`}
      className={`${focused ? "flex" : "hidden lg:flex"} min-w-0 flex-col overflow-hidden rounded-3xl border bg-charcoal-light shadow-lift transition-all duration-300 ${
        focused ? "border-white/30" : "border-white/10 lg:opacity-90 lg:hover:opacity-100"
      }`}
      style={focused ? { boxShadow: `0 0 0 2px ${t.base}, 0 20px 50px -20px rgba(0,0,0,0.6)` } : undefined}
    >
      {/* the video: the person, framed in their own room */}
      <button
        onClick={onFocus}
        aria-label={focused ? `${a.name} is in focus` : `Talk to ${a.name}`}
        className={`relative block w-full shrink-0 overflow-hidden text-left transition-[height] duration-300 ${focused ? "h-[260px] lg:h-[300px]" : "h-[220px]"}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ROOMS[id]} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover blur-md brightness-75" />
        {state !== "connecting" && (
          // Centred by the flex box (the fade-in animates transform, so it can't also centre).
          <div className="absolute inset-0 flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={face}
              src={buddySprite(id, face)}
              alt={`${a.name}, ${face}`}
              className="h-full w-auto max-w-none animate-risein object-contain"
              style={{ WebkitMaskImage: fade, maskImage: fade }}
            />
          </div>
        )}
        {state === "connecting" && (
          <div className="absolute inset-0 grid place-items-center">
            <p className="flex items-center gap-2 rounded-full bg-charcoal/75 px-3 py-1.5 text-sm">
              <span aria-hidden className="h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Calling {a.name}…
            </p>
          </div>
        )}
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-charcoal/60 to-transparent" />
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <span className="min-w-0 rounded-xl bg-charcoal/75 px-2.5 py-1 backdrop-blur">
            <span className="block truncate text-sm font-semibold leading-tight">
              {a.name} <span aria-hidden>{a.emoji}</span>
            </span>
            <span className="block truncate text-[11px] leading-tight text-paper/75">
              <span aria-label="private call">🔒</span> {a.archetype}
            </span>
          </span>
          <span className="shrink-0 rounded-full bg-charcoal/70 px-2 py-0.5 backdrop-blur">
            <StatusDot state={state} />
          </span>
        </div>
        {state === "speaking" && (
          <span aria-hidden className="absolute bottom-3 left-3 flex h-6 items-end gap-0.5 rounded-full bg-charcoal/70 px-2 py-1">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="w-1 animate-pulse rounded-full bg-[#4ADE80]" style={{ height: `${[8, 14, 10, 16][i]}px`, animationDelay: `${i * 120}ms` }} />
            ))}
          </span>
        )}
      </button>

      {/* who they are, and the conversation (always on a solid surface, so it reads) */}
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        {identity && (
          <div>
            <p className={`text-sm leading-snug text-paper/85 ${more ? "" : "line-clamp-2"}`}>
              <span className="font-semibold text-paper">Today: </span>
              {identity}
            </p>
            {identity.length > 110 && (
              <button onClick={() => setMore((v) => !v)} className="text-xs font-medium text-paper/55 hover:text-paper">
                {more ? "less" : "more"}
              </button>
            )}
          </div>
        )}

        {focused ? (
          <div ref={scroll} className="scroll-slim h-64 space-y-2 overflow-y-auto rounded-2xl bg-black/25 p-3" aria-live="polite" aria-label={`Your call with ${a.name}`}>
            {thread.length === 0 && state !== "thinking" && <p className="text-sm text-paper/50">Connecting…</p>}
            {thread.map((m) =>
              m.role === "system" ? (
                <p key={m.id} className="text-center text-xs italic text-paper/50">
                  {m.content}
                </p>
              ) : m.role === "user" ? (
                <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-indigo px-3 py-2 text-sm leading-snug text-paper">
                  {m.content}
                </p>
              ) : (
                <p key={m.id} className="w-fit max-w-[90%] animate-risein rounded-2xl rounded-bl-md bg-paper px-3 py-2 text-sm leading-snug text-ink">
                  <Inline text={m.content} />
                </p>
              ),
            )}
            {state === "thinking" && thread.length > 0 && <Dots />}
          </div>
        ) : (
          <div className="rounded-2xl bg-black/25 p-3" aria-live="polite">
            {state === "thinking" ? (
              <Dots />
            ) : lastTheirs ? (
              <p className="line-clamp-4 text-sm leading-snug text-paper/90">
                <span className="font-semibold" style={{ color: t.soft }}>
                  {a.name}:{" "}
                </span>
                <Inline text={lastTheirs.content} />
              </p>
            ) : (
              <p className="text-sm text-paper/50">Connecting…</p>
            )}
          </div>
        )}

        {focused ? (
          <div className="mt-auto flex gap-2 rounded-2xl border border-white/15 bg-white/5 p-1.5">
            <textarea
              value={input}
              onChange={(e) => onInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSend();
                }
              }}
              rows={1}
              disabled={disabled}
              placeholder={`Say something to ${a.name}…`}
              aria-label={`Message to ${a.name}`}
              className="min-w-0 flex-1 resize-none bg-transparent p-2 text-sm text-paper outline-none placeholder:text-paper/45"
            />
            <button onClick={onSend} disabled={disabled || !input.trim() || state !== "idle"} className="btn-primary !px-4 !py-2 text-sm">
              Talk
            </button>
          </div>
        ) : (
          <button onClick={onFocus} className="btn mt-auto !py-2 border border-white/15 bg-white/5 text-sm text-paper hover:bg-white/10">
            Talk to {a.name} →
          </button>
        )}
      </div>
    </section>
  );
}

function Dots() {
  return (
    <p className="w-fit rounded-2xl bg-paper/90 px-3 py-2" aria-label="thinking">
      <span className="inline-flex gap-1">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-navy/40" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-navy/40 [animation-delay:120ms]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-navy/40 [animation-delay:240ms]" />
      </span>
    </p>
  );
}
