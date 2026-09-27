"use client";

import { AttachButton, DocChips, readingNote } from "@/components/Attach";
import { MyNotes } from "@/components/Notes";
import { QuickSummary } from "@/components/QuickSummary";
import { useDocAttach } from "@/lib/useDocAttach";
import type { Attachment } from "@/lib/docs";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BackLink } from "@/components/atoms";
import { Nex } from "@/components/Companion";
import { BeforeAfter } from "@/components/BeforeAfter";
import { ArrivalScene, FarewellScene } from "@/components/ConversationExperience";
import { Inline, prefersReducedMotion } from "@/components/ChatBits";
import { ObservatoryPhone } from "@/components/ObservatoryPhone";
import { VoiceButton, VoiceNote } from "@/components/VoiceButton";
import { useVoiceInput } from "@/lib/useVoiceInput";
import { SpeechBubble, ThoughtCloud, YouBubble } from "@/components/HangoutStage";
import { FIRST_LINE_PAUSE, beatAfter, speakDuration } from "@/lib/hangout";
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
  // Documents go with your next question (to one call, or all three); they're on the idea for everyone.
  const docs = useDocAttach({ ideaId: idea.id, via: persona.id, perMessage: true, ideaText: `${idea.structure.headline}. ${idea.structure.problem}` });
  // "Investigate →" from the Structured tab: the question is ready to put to all three.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    if (q) setAllText(q.slice(0, 500));
  }, []);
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
      // Spoken, not typed: the first line lands after a breath, the next once the last has been said.
      for (const [i, l] of lines.entries()) {
        await sleep(prefersReducedMotion() ? 0 : i === 0 ? FIRST_LINE_PAUSE : beatAfter(lines[i - 1].content));
        commit([l]);
      }
      if (lines.length) await sleep(prefersReducedMotion() ? 0 : speakDuration(lines[lines.length - 1].content));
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

  function say(id: CustomerId, text: string, attachments: Attachment[] = []) {
    commit([{ id: uid("m"), role: "user", content: text, thread: id, ...(attachments.length ? { attachments } : {}), createdAt: now() }]);
    return request(id, "reply");
  }
  const shared = (typed: string, attachments: Attachment[]) =>
    typed || (attachments.length ? `I've shared ${attachments.length === 1 ? "a document" : "some documents"}: have a look.` : "");

  function send(id: CustomerId) {
    if (state[id] !== "idle" || leaving !== "no" || docs.reading) return;
    if (!inputs[id].trim() && !docs.pending.length) return;
    const attachments = docs.take();
    const text = shared(inputs[id].trim(), attachments);
    speech.cancel();
    setInputs((p) => ({ ...p, [id]: "" }));
    void say(id, text, attachments);
  }

  // Speak, to whoever's call is in front: written down first (gpt-transcribe when configured),
  // then sent like anything you'd type. If they're mid-reply, it waits in the box for you.
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const voiceTurn = useRef<(t: string) => void>(() => {});
  const speech = useVoiceInput((t, isFinal, engine) => {
    if (!isFinal) return;
    if (engine === "openai") voiceTurn.current(t);
    else setInputs((p) => ({ ...p, [focusRef.current]: p[focusRef.current] ? `${p[focusRef.current]} ${t}`.replace(/\s+/g, " ") : t }));
  });
  voiceTurn.current = (t: string) => {
    const id = focus;
    const said = [inputs[id].trim(), t].filter(Boolean).join(" ");
    if (state[id] !== "idle" || leaving !== "no" || applied) setInputs((p) => ({ ...p, [id]: said }));
    else {
      setInputs((p) => ({ ...p, [id]: "" }));
      void say(id, said);
    }
  };

  /** The same question, asked three times in three private calls. */
  function askAll() {
    if ((!allText.trim() && !docs.pending.length) || leaving !== "no" || docs.reading) return;
    const ready = CUSTOMER_IDS.filter((id) => state[id] === "idle");
    if (!ready.length) return;
    const attachments = docs.take();
    const text = shared(allText.trim(), attachments);
    setAllText("");
    void Promise.all(ready.map((id) => say(id, text, attachments)));
  }

  const talked = (id: CustomerId) => messages.some((m) => m.thread === id && m.role === "user");
  // What's new on a call you're not looking at (a reply to "ask all three", say).
  const replies = (id: CustomerId) => messages.filter((m) => m.thread === id && m.role === "persona").length;
  const [seen, setSeen] = useState<Partial<Record<CustomerId, number>>>({});
  useEffect(() => {
    setSeen((p) => ({ ...p, [focus]: messages.filter((m) => m.thread === focus && m.role === "persona").length }));
  }, [focus, messages]);
  // Everyone who's answered something you asked: their latest takes, side by side, on request.
  const [comparing, setComparing] = useState(false);
  const comparable = CUSTOMER_IDS.filter((id) => {
    const own = messages.filter((m) => m.thread === id);
    const u = own.map((m) => m.role).lastIndexOf("user");
    return u >= 0 && own.slice(u + 1).some((m) => m.role === "persona");
  });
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
        {/* header, kept to one row so the call gets the height */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
            <div className="inline-block rounded-full bg-paper/90 pr-3 text-ink shadow-card">
              <BackLink href={`/idea/${idea.id}`}>Observatory</BackLink>
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-semibold leading-tight sm:text-2xl">Your customer calls</h1>
              <p className="flex items-center gap-1.5 text-xs text-paper/65 sm:text-sm">
                <span aria-hidden>🔒</span>
                Three private calls. They can&apos;t see or hear each other.
              </p>
            </div>
          </div>
          <MyNotes idea={idea} className="ml-auto" />
          <div className="hidden items-center gap-1.5 rounded-full bg-white/10 py-1 pl-1 pr-3 text-xs text-paper/75 sm:flex">
            <Nex size={28} emotion={nexNotePose(lastLine?.emotion, lastLine?.id ?? "", anyBusy)} float={false} />
            Nex is taking notes <span aria-hidden>📝</span>
          </div>
        </div>
        {notices.length > 0 && (
          <div className="mt-3 rounded-xl border border-white/15 bg-white/5 p-3 text-sm text-paper/80">
            {notices.map((n, i) => (
              <p key={i}>🛈 {n}</p>
            ))}
          </div>
        )}

        {/* one tab per call: switch any time, each keeps its place */}
        <div className="mt-3">
          <div role="tablist" aria-label="Your three calls" className="grid grid-cols-3 gap-2">
            {CUSTOMER_IDS.map((id) => (
              <SwitchChip
                key={id}
                id={id}
                state={state[id]}
                active={focus === id}
                unread={focus !== id && replies(id) > (seen[id] ?? 0)}
                onClick={() => setFocus(id)}
                messages={messages}
              />
            ))}
          </div>
          {comparable.length >= 2 && (
            <div className="mt-2 flex justify-end">
              <button onClick={() => setComparing((v) => !v)} aria-expanded={comparing} className="text-xs font-medium text-paper/70 hover:text-paper">
                {comparing ? "Hide the comparison" : "⚖️ Compare their answers"}
              </button>
            </div>
          )}
          {comparing && comparable.length >= 2 && <Compare ids={comparable} messages={messages} />}
        </div>

        {/* the call in front (left), and everything around it (right) */}
        <div className="mt-3 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-4">
          <div>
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
                voice={<VoiceButton voice={speech} compact dark stopLabel="done, say it" disabled={leaving !== "no" || applied} />}
                voiceNote={<VoiceNote voice={speech} dark />}
              />
            ))}
          </div>

          <aside className="mt-3 space-y-3 lg:sticky lg:top-4 lg:mt-0">
            <CallNotes id={focus} who={customers?.[focus]} thread={messages.filter((m) => m.thread === focus)} />

        {/* ask all three, privately */}
        {!applied && leaving === "no" && (
          <div className="relative rounded-2xl border border-white/15 bg-charcoal-light/90 p-3">
            <label htmlFor="ask-all" className="block px-1 text-xs text-paper/45">
              <span className="font-semibold uppercase tracking-wide text-paper/60">
                <span aria-hidden>🔒</span> Ask all three, separately
              </span>{" "}
              · each hears it on their own call, never the others&apos; answers
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row lg:flex-col">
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
              <div className="flex items-center gap-2">
                <AttachButton onPick={docs.pick} compact dark disabled={leaving !== "no" || docs.full || docs.pending.length >= 3} />
                <QuickSummary idea={idea} persona={persona} messages={messages} dark disabled={anyBusy} />
                <button onClick={askAll} disabled={(!allText.trim() && !docs.pending.length) || docs.reading || CUSTOMER_IDS.every((id) => state[id] !== "idle")} className="btn-primary flex-1 !py-2">
                  {docs.reading ? "Reading…" : "Ask each privately"}
                </button>
              </div>
            </div>
            {(docs.pending.length > 0 || docs.error) && (
              <div className="mt-2 space-y-1">
                <DocChips docs={docs.pending} onRemove={docs.remove} dark />
                <p role={docs.error ? "alert" : undefined} className={`text-xs ${docs.error ? "text-coral" : "text-paper/50"}`}>
                  {docs.error ?? (docs.reading ? `${readingNote(docs.pending)} They'll go with your next question.` : "They'll go with your next question, to one call or all three.")}
                </p>
              </div>
            )}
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
          <div className="card animate-risein p-6 text-ink">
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
          </aside>
        </div>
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
          feedback={{ personaId: persona.id, personaName: "the customer trio", ideaId: idea.id, ideaTitle: idea.structure.headline, sessionId: convId ?? undefined }}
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

function SwitchChip({
  id,
  state,
  active,
  unread,
  onClick,
  messages,
}: {
  id: CustomerId;
  state: CallState;
  active: boolean;
  unread: boolean;
  onClick: () => void;
  messages: ChatMessage[];
}) {
  const c = CAST_BY_ID[id];
  const t = token(c.token);
  const face = faceFor(id, messages.filter((m) => m.thread === id), state);
  const status = state === "idle" ? (active ? "talking with you" : "on hold") : state === "connecting" ? "connecting…" : state === "thinking" ? "thinking…" : "speaking";
  return (
    <button
      role="tab"
      aria-selected={active}
      aria-label={`${c.name}, ${CUSTOMERS[id].archetype}${unread ? ", new reply" : ""}`}
      onClick={onClick}
      className={`relative flex items-center gap-2 rounded-2xl border p-1.5 pr-2 text-left transition-colors sm:gap-3 sm:p-2 sm:pr-3 ${
        active ? "border-white/40 bg-white/15" : "border-white/10 bg-white/5 hover:bg-white/10"
      }`}
      style={active ? { boxShadow: `inset 0 -3px 0 ${t.base}` } : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={buddySprite(id, face)} alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover object-top sm:h-12 sm:w-12" style={{ boxShadow: active ? `0 0 0 2px ${t.base}` : undefined }} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold sm:text-base">
          {c.name} <span aria-hidden className="hidden sm:inline">{CUSTOMERS[id].emoji}</span>
        </span>
        <span className="hidden truncate text-xs text-paper/65 sm:block">{CUSTOMERS[id].archetype}</span>
        <span className="flex items-center gap-1 truncate text-[10px] text-paper/60 sm:text-[11px]">
          <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${state === "idle" ? "bg-[#4ADE80]/70" : state === "speaking" ? "animate-pulse bg-[#4ADE80]" : "animate-pulse bg-amber"}`} />
          {status}
        </span>
      </span>
      {unread && (
        <span className="absolute -right-1 -top-1 rounded-full bg-coral px-1.5 py-0.5 text-[10px] font-semibold text-paper shadow-card" aria-hidden>
          new
        </span>
      )}
    </button>
  );
}

/** Their latest answers to what you asked, side by side (each still from their own private call). */
function Compare({ ids, messages }: { ids: CustomerId[]; messages: ChatMessage[] }) {
  return (
    <div className="mt-2 grid animate-risein gap-2 sm:grid-cols-3">
      {ids.map((id) => {
        const own = messages.filter((m) => m.thread === id);
        const u = own.map((m) => m.role).lastIndexOf("user");
        const asked = own[u];
        const said = own.slice(u + 1).filter((m) => m.role === "persona");
        const t = token(CAST_BY_ID[id].token);
        return (
          <div key={id} className="rounded-2xl border border-white/15 bg-charcoal-light/90 p-3 text-sm">
            <p className="font-semibold" style={{ color: t.soft }}>
              {CUSTOMERS[id].name} <span className="text-xs font-normal text-paper/55">· {CUSTOMERS[id].archetype}</span>
            </p>
            <p className="mt-1 text-xs text-paper/55">You asked: &ldquo;{asked?.content}&rdquo;</p>
            <div className="mt-1.5 space-y-1 text-paper/90">
              {said.map((m) => (
                <p key={m.id}>
                  <Inline text={m.content} />
                </p>
              ))}
            </div>
          </div>
        );
      })}
    </div>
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
  voice,
  voiceNote,
}: {
  id: CustomerId;
  voice?: React.ReactNode;
  voiceNote?: React.ReactNode;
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
  const c = CAST_BY_ID[id];
  const t = token(c.token);
  const face = faceFor(id, thread, state);
  // The moment, like the hangout: what you just said, and their answer to it (not a chat log).
  const lastUserIdx = thread.map((m) => m.role).lastIndexOf("user");
  const lastUser = lastUserIdx >= 0 ? thread[lastUserIdx] : undefined;
  const exchange = thread.slice(lastUserIdx + 1).filter((m) => m.role === "persona");
  const lines = exchange.slice(focused ? -2 : -1);
  const note = [...thread.slice(lastUserIdx + 1)].reverse().find((m) => m.role === "system");
  const newest = lines[lines.length - 1];

  return (
    <section
      aria-label={`Private call with ${a.name}`}
      className={`${focused ? "flex" : "hidden"} relative h-[calc(100dvh-150px)] min-h-[460px] min-w-0 flex-col overflow-hidden rounded-3xl border shadow-lift transition-all duration-300 lg:h-[calc(100dvh-170px)] ${
        focused ? "border-white/30" : "border-white/10"
      }`}
      style={focused ? { boxShadow: `0 0 0 2px ${t.base}, 0 20px 50px -20px rgba(0,0,0,0.6)` } : undefined}
    >
      {/* their room, as the backdrop of their call */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ROOMS[id]} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-charcoal/35 via-charcoal/55 to-charcoal/95" />

      <div className="relative flex min-h-0 flex-1 flex-col p-3.5">
        <div className="flex items-center justify-between gap-2 text-paper">
          <span className="rounded-full bg-charcoal/60 px-2 py-0.5 text-[11px] text-paper/80 backdrop-blur">🔒 private call</span>
          <span className="rounded-full bg-charcoal/60 px-2 py-0.5 backdrop-blur">
            <StatusDot state={state} />
          </span>
        </div>

        {/* the stage: what you said, their answer in a bubble, and them */}
        <div className="mt-2 flex min-h-0 flex-1 flex-col items-center text-left">
          {/* what's being said: fills the space above them, and scrolls inside if it's long */}
          <div className="scroll-slim flex min-h-0 w-full flex-1 flex-col overflow-y-auto">
          <div className="mx-auto mt-auto flex w-full max-w-3xl flex-col items-center gap-2 pb-3">
            {lastUser && focused && (
              <div className="flex w-full justify-end">
                <YouBubble text={lastUser.content} dim={exchange.length > 0} attachments={lastUser.attachments} />
              </div>
            )}
            {note && <p className="rounded-xl bg-paper/85 px-3 py-1.5 text-xs text-navy/70">{note.content}</p>}
            {lines.map((m) => (
              <SpeechBubble key={m.id} message={m} active={m === newest} earlier={m !== newest} tail="down" compact={!focused} />
            ))}
          </div>
          </div>
          <figure className="relative flex shrink-0 flex-col items-center">
            <div className={`relative transition-transform duration-300 ease-out ${state === "speaking" ? "-translate-y-1 scale-[1.04]" : ""}`}>
              {state === "connecting" ? (
                <div className="grid h-[150px] w-[150px] place-items-center sm:h-[180px] sm:w-[180px]">
                  <span aria-hidden className="h-6 w-6 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                </div>
              ) : (
                // A new face remounts the image, so every expression change pops.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={face}
                  src={buddySprite(id, face)}
                  alt={`${a.name}, ${face}`}
                  draggable={false}
                  className="relative z-10 h-[150px] w-auto max-w-full animate-pop object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.45)] sm:h-[180px] lg:h-[200px]"
                />
              )}
              {state === "thinking" && <ThoughtCloud />}
            </div>
            <figcaption
              className="relative z-10 -mt-2 rounded-full bg-paper/95 px-3 py-1 text-center leading-tight shadow-card"
              style={{ boxShadow: state === "speaking" ? `0 0 0 2px ${t.base}` : undefined }}
            >
              <span className="text-sm font-semibold" style={{ color: t.ink }}>
                {a.name} <span aria-hidden>{a.emoji}</span>
              </span>
              <span className="block text-[11px] text-navy/60">{a.archetype}</span>
            </figcaption>
          </figure>
        </div>

        {focused ? (
          // (on laptops it starts clear of your phone, which rests in the bottom-left corner)
          <div className="mt-3 shrink-0 lg:ml-32">
          <div className="flex items-center gap-2 rounded-2xl border border-white/20 bg-charcoal/80 p-1.5 backdrop-blur">
            {voice}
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
              className="min-w-0 flex-1 resize-none bg-transparent p-2 text-sm text-paper outline-none placeholder:text-paper/50"
            />
            <button onClick={onSend} disabled={disabled || !input.trim() || state !== "idle"} className="btn-primary !px-4 !py-2 text-sm">
              Say it
            </button>
          </div>
          {voiceNote}
          </div>
        ) : (
          <button onClick={onFocus} className="btn mt-3 !py-2 border border-white/20 bg-charcoal/60 text-sm text-paper backdrop-blur hover:bg-charcoal/80">
            Talk to {a.name} →
          </button>
        )}
      </div>
    </section>
  );
}

/** Beside the call: who they are today, and the call so far. */
function CallNotes({ id, who, thread }: { id: CustomerId; who?: CustomerTrio[CustomerId]; thread: ChatMessage[] }) {
  const a = CUSTOMERS[id];
  const t = token(CAST_BY_ID[id].token);
  const [open, setOpen] = useState(false);
  const scroll = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [thread.length, open, id]);
  return (
    <div className="rounded-2xl border border-white/15 bg-charcoal-light/90 p-3 text-sm">
      <p className="font-semibold" style={{ color: t.soft }}>
        {a.name} <span aria-hidden>{a.emoji}</span> <span className="text-xs font-normal text-paper/55">· {a.archetype}</span>
      </p>
      {who?.role && (
        <p className="mt-1 leading-snug text-paper/85">
          <span className="font-semibold text-paper">Today: </span>
          {who.role}
          {who.situation && <span className="text-paper/65"> {who.situation}</span>}
        </p>
      )}
      <p className="mt-1.5 text-xs italic text-paper/55">&ldquo;{a.coreQuestion}&rdquo;</p>
      {thread.length > 0 && (
        <div className="mt-2 border-t border-white/10 pt-2">
          <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-xs font-medium text-paper/65 hover:text-paper">
            📜 {open ? "Hide" : "Show"} this call so far ({thread.length})
          </button>
          {open && (
            <div ref={scroll} className="scroll-slim mt-2 max-h-[40vh] space-y-1.5 overflow-y-auto pr-1">
              {thread.map((m) => (
                <p key={m.id} className={m.role === "system" ? "text-xs italic text-paper/50" : m.role === "user" ? "text-paper/80" : "text-paper"}>
                  {m.role !== "system" && (
                    <span className="font-semibold" style={{ color: m.role === "user" ? undefined : t.soft }}>
                      {m.role === "user" ? "You" : a.name}:{" "}
                    </span>
                  )}
                  <Inline text={m.content} />
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
