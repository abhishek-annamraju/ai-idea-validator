"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BackLink } from "@/components/atoms";
import { Nex } from "@/components/Companion";
import { BeforeAfter } from "@/components/BeforeAfter";
import { useIdeaStore } from "@/lib/store";
import { useSpeech } from "@/lib/useSpeech";
import { converse, research } from "@/lib/client";
import { ideaToSnapshot } from "@/lib/conversation/contract";
import { recommendNext } from "@/lib/recommend";
import { BUDDY_CAST, CAST_BY_ID, buddySprite, type Expression } from "@/lib/buddies";
import { token } from "@/lib/palette";
import { uid, now } from "@/lib/id";
import { callName, type PersonaDefinition, type PersonaEnvironment } from "@/lib/personas";
import type { ChatMessage, Idea, InvestigationResult, Source } from "@/lib/types";

/**
 * A conversation that feels like texting, not a form: replies arrive one text at
 * a time behind a typing indicator, you can cut in whenever you like, and group
 * personas (your buddies) talk to you *and* each other — each line with its own
 * facial expression.
 */

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** How long a line "takes to type" — enough to feel human, never sluggish. */
function typingDelay(text: string): number {
  if (prefersReducedMotion()) return 0;
  return Math.min(2000, 550 + text.length * 14);
}

/** An unfinished conversation with this persona (or one of its old aliases), if any. */
function findOpenConversation(idea: Idea, persona: PersonaDefinition) {
  const ids = [persona.id, ...(persona.aliases ?? [])];
  return idea.conversations.find((c) => ids.includes(c.personaId) && !c.endedAt && c.messages.length > 0);
}

export function ConversationExperience({ idea, persona }: { idea: Idea; persona: PersonaDefinition }) {
  const startConversation = useIdeaStore((s) => s.startConversation);
  const appendMessages = useIdeaStore((s) => s.appendMessages);
  const concludeConversation = useIdeaStore((s) => s.concludeConversation);

  const group = Boolean(persona.cast?.length);
  const cast = (persona.cast ?? []).map((id) => CAST_BY_ID[id]).filter(Boolean);

  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  /** How many of `messages` are on screen; the rest are still being "typed". */
  const [shown, setShown] = useState(0);
  const [awaiting, setAwaiting] = useState(false); // waiting on the network
  const env = persona.environment;
  // A fresh visit starts at the front door; resuming drops you straight back in.
  const [arrived, setArrived] = useState(() => !env.arrival || Boolean(findOpenConversation(idea, persona)));
  const [notices, setNotices] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [result, setResult] = useState<InvestigationResult | null>(null);
  const [applied, setApplied] = useState(false);
  const [researching, setResearching] = useState(false);
  const stagedEvidence = useRef<Source[]>([]);

  const started = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dark = persona.environment.dark ?? false;
  const snapshot = useMemo(() => ideaToSnapshot(idea), [idea]);

  const speech = useSpeech((t, isFinal) => {
    if (isFinal) setInput((p) => (p ? `${p} ${t}`.replace(/\s+/g, " ") : t));
  });

  // Seed: resume an open conversation with this persona (or an alias), or start fresh.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const existing = findOpenConversation(idea, persona);
    if (existing) {
      setConvId(existing.id);
      setMessages(existing.messages);
      setShown(existing.messages.length);
      return;
    }
    const id = startConversation(idea.id, persona.id);
    setConvId(id);
    void request("open", [], id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reveal queued lines one at a time, each behind its own typing indicator —
  // but only once you've let everyone in (the opening loads behind the door scene).
  const pending = messages[shown];
  useEffect(() => {
    if (!pending || !arrived) return;
    if (pending.role !== "persona") {
      setShown((n) => n + 1);
      return;
    }
    const t = setTimeout(() => setShown((n) => n + 1), typingDelay(pending.content));
    return () => clearTimeout(t);
  }, [pending, arrived]);

  const revealing = shown < messages.length;
  const typingLine = revealing && pending?.role === "persona" ? pending : null;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [shown, awaiting]);

  function commit(newMsgs: ChatMessage[], id = convId) {
    setMessages((prev) => [...prev, ...newMsgs]);
    if (id) appendMessages(idea.id, id, newMsgs);
  }

  async function request(action: "open" | "reply", history: ChatMessage[], id = convId) {
    setAwaiting(true);
    try {
      const res = await converse({ action, personaId: persona.id, idea: snapshot, messages: history });
      if (res.notices?.length) setNotices((n) => [...new Set([...n, ...res.notices!])]);
      commit(res.messages ?? [], id);
    } catch {
      commit([sysMsg("Hmm, the connection dropped for a sec — say that again?")], id);
    } finally {
      setAwaiting(false);
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || awaiting) return;
    speech.stop();
    // Cutting in mid-reply is fine: finish showing what was already said, then you speak.
    const history = [...messages];
    const userMsg: ChatMessage = { id: uid("m"), role: "user", content: text, createdAt: now() };
    setShown(history.length + 1);
    commit([userMsg]);
    setInput("");
    await request("reply", [...history, userMsg]);
  }

  async function runResearch() {
    if (researching) return;
    setResearching(true);
    const depth = idea.mode === "hobby" ? "quick" : "deep";
    const query = [
      idea.structure.headline,
      "existing solutions, competitors, alternatives, market demand",
      idea.structure.domain !== "general" ? `in ${idea.structure.domain}` : "",
    ]
      .filter(Boolean)
      .join(" — ");
    try {
      const res = await research(query, depth);
      if (!res.available) {
        commit([sysMsg(res.notice || "Live research isn't configured — these questions stay Unknown until real evidence is gathered.")]);
      } else if (res.sources.length === 0) {
        commit([sysMsg(res.notice || "I searched but couldn't find citable sources for this. That's an honest Unknown, not a dead end.")]);
      } else {
        stagedEvidence.current.push(...res.sources);
        const list = res.sources.map((s) => `• ${s.title}${s.url ? ` — ${s.url}` : ""}`).join("\n");
        commit([sysMsg(`${res.summary || "Here's what I could actually source:"}\n\n${list}\n\nThese are real sources — staged as evidence for when you wrap up.`)]);
      }
    } catch {
      commit([sysMsg("The search didn't complete, so I won't guess. We'll leave this as Unknown.")]);
    } finally {
      setResearching(false);
    }
  }

  async function wrapUp() {
    if (awaiting) return;
    setShown(messages.length);
    setAwaiting(true);
    try {
      const res = await converse({ action: "conclude", personaId: persona.id, idea: snapshot, messages });
      if (res.notices?.length) setNotices((n) => [...new Set([...n, ...res.notices!])]);
      let r = res.result ?? emptyResult();
      if (stagedEvidence.current.length > 0) {
        r = {
          ...r,
          sources: [...r.sources, ...stagedEvidence.current],
          newEvidence: [
            ...r.newEvidence,
            ...stagedEvidence.current.slice(0, 3).map((s) => ({
              id: uid("ev"),
              statement: `Source found: ${s.title}`,
              provenance: "source" as const,
              polarity: "neutral" as const,
              dimension: "evidence_quality" as const,
              source: s,
              createdAt: now(),
            })),
          ],
        };
      }
      setResult(r);
    } catch {
      setResult(emptyResult());
    } finally {
      setAwaiting(false);
    }
  }

  function applyResult() {
    if (!result || !convId) return;
    concludeConversation(idea.id, convId, persona.id, result);
    setResult(null);
    setApplied(true);
  }

  // Each buddy's current face: what they last said — or how they react right now.
  const visible = messages.slice(0, shown);
  const userTyping = input.trim().length > 0 && !awaiting && !revealing;
  function faceFor(speakerId: string): Expression {
    if (typingLine?.speaker === speakerId) return "think";
    if (awaiting) return "think";
    if (userTyping) return speakerId === "maya" ? "dreamy" : "sip";
    const last = [...visible].reverse().find((m) => m.speaker === speakerId && m.emotion);
    return (last?.emotion as Expression) ?? "grin";
  }

  const rec = applied ? recommendNext(useIdeaStore.getState().ideas[idea.id] ?? idea) : null;
  const canWrapUp = messages.some((m) => m.role === "user");

  return (
    <main className="relative min-h-dvh transition-colors" style={{ background: env.gradient }}>
      {env.backdropImage ? <Backdrop src={env.backdropImage} /> : null}
      {/* floating environment props (only for rooms without a photo) */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        {(env.backdropImage ? [] : env.props).map((p, i) => (
          <span
            key={i}
            className="absolute animate-floaty opacity-[0.13] blur-[0.5px]"
            style={{
              left: `${[8, 82, 20, 70][i % 4]}%`,
              top: `${[18, 26, 72, 64][i % 4]}%`,
              fontSize: "5rem",
              animationDelay: `${i * 0.9}s`,
              filter: dark ? "grayscale(0.3)" : undefined,
            }}
          >
            {p}
          </span>
        ))}
      </div>

      <div className="relative z-10 mx-auto grid max-w-6xl gap-6 px-4 pb-28 pt-6 sm:px-8 sm:pt-8 lg:grid-cols-[300px_1fr]">
        {/* Who you're with + where you are */}
        <aside className="lg:sticky lg:top-8 lg:self-start">
          <div className={env.backdropImage ? "inline-block rounded-full bg-paper/85 pr-3 shadow-card backdrop-blur" : ""}>
            <BackLink href={`/idea/${idea.id}`}>
              <span className={dark ? "text-paper/80" : ""}>Observatory</span>
            </BackLink>
          </div>
          <div className={`card mt-3 overflow-hidden ${dark ? "border-white/10 bg-charcoal-light text-paper" : ""}`}>
            <div className="p-4 text-center lg:p-5">
              {group ? (
                <div className="flex items-end justify-center gap-3">
                  {cast.map((c) => (
                    <figure key={c.id} className="flex flex-col items-center">
                      <BuddyFace speaker={c.id} emotion={faceFor(c.id)} size={104} className="h-20 w-20 lg:h-[104px] lg:w-[104px]" />
                      <figcaption className="mt-1 leading-tight">
                        <span className="block text-sm font-semibold" style={{ color: token(c.token).ink }}>
                          {c.name}
                        </span>
                        <span className="block text-[11px] text-navy/55">{c.occupation}</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              ) : (
                <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-warmbg text-4xl shadow-inset">
                  <span aria-hidden>{persona.emoji}</span>
                </div>
              )}
              <h1 className={`mt-3 font-display text-xl font-semibold ${dark ? "text-paper" : "text-ink"}`}>{persona.name}</h1>
              <p className={`text-sm ${dark ? "text-paper/70" : "text-navy/65"}`}>{persona.role}</p>
              <p className={`mt-3 hidden text-sm italic lg:block ${dark ? "text-paper/80" : "text-ink/70"}`}>&ldquo;{persona.lens}&rdquo;</p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {persona.simulated && <span className="chip bg-terracotta-soft text-terracotta">simulated perspective</span>}
                {persona.research && <span className="chip bg-teal-soft text-teal">evidence-first</span>}
              </div>
            </div>
            <div className={`border-t px-5 py-3 text-xs ${dark ? "border-white/10 text-paper/60" : "border-stone/70 text-navy/60"}`}>
              <p className="font-semibold uppercase tracking-wide">You&apos;ve entered</p>
              <p className="mt-0.5">{persona.environment.name}</p>
              <p className="mt-1 hidden italic lg:block">{persona.environment.description}</p>
            </div>
          </div>

          {persona.research && (
            <button onClick={runResearch} disabled={researching} className="btn-ghost mt-3 w-full">
              {researching ? "Searching…" : "🔎 Run research"}
            </button>
          )}
        </aside>

        {/* The chat */}
        <section
          className={`min-w-0 ${
            env.backdropImage ? "rounded-3xl border border-white/50 bg-paper/70 p-3 shadow-card backdrop-blur-md sm:p-4" : ""
          }`}
        >
          <div className={`mb-3 flex items-center gap-2 text-xs ${dark ? "text-paper/60" : "text-navy/60"}`}>
            <Nex size={28} emotion="search" float={false} />
            <span>Nex is in the corner, quietly taking notes 📝</span>
          </div>
          {notices.length > 0 && (
            <div
              className={`mb-4 rounded-xl border p-3 text-sm ${
                dark ? "border-white/15 bg-white/5 text-paper/80" : "border-amber/40 bg-amber-soft/70 text-ink/80"
              }`}
            >
              {notices.map((n, i) => (
                <p key={i} className="flex gap-2">
                  <span aria-hidden>🛈</span>
                  {n}
                </p>
              ))}
            </div>
          )}

          <div
            ref={scrollRef}
            className="scroll-slim max-h-[62dvh] space-y-3 overflow-y-auto pr-1"
            aria-live="polite"
            aria-relevant="additions"
          >
            {visible.map((m, i) => (
              <MessageBubble
                key={m.id}
                message={m}
                persona={persona}
                dark={dark}
                continued={i > 0 && isSameSpeaker(visible[i - 1], m)}
              />
            ))}
            {(typingLine || (awaiting && !revealing)) && (
              <TypingIndicator persona={persona} speaker={typingLine?.speaker} group={group} dark={dark} />
            )}
          </div>

          {/* Composer */}
          {!applied && (
            <div
              className={`mt-4 rounded-2xl border p-3 ${
                dark ? "border-white/15 bg-charcoal-light" : "border-stone bg-paper shadow-card"
              }`}
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder={group ? "Say something to Kai & Maya…" : `Talk to ${persona.name}…`}
                rows={2}
                className={`w-full resize-none bg-transparent p-2 outline-none ${
                  dark ? "text-paper placeholder:text-paper/40" : "text-ink placeholder:text-navy/35"
                }`}
                aria-label={`Message to ${persona.name}`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  {speech.supported && (
                    <button
                      onClick={() => (speech.listening ? speech.stop() : speech.start())}
                      className={speech.listening ? "btn-primary !py-2" : "btn-ghost !py-2"}
                      aria-pressed={speech.listening}
                    >
                      <span aria-hidden>🎙️</span>
                      {speech.listening ? "Listening…" : "Speak"}
                    </button>
                  )}
                  <button
                    onClick={wrapUp}
                    disabled={!canWrapUp || awaiting}
                    className={`btn !py-2 ${dark ? "text-paper/80 hover:bg-white/10" : "text-navy/70 hover:bg-stone/60"}`}
                  >
                    Wrap up &amp; see what changed
                  </button>
                </div>
                <button onClick={() => void send()} disabled={!input.trim() || awaiting} className="btn-primary !py-2">
                  Send
                </button>
              </div>
              {!canWrapUp && (
                <p className={`px-2 pt-2 text-xs ${dark ? "text-paper/50" : "text-navy/45"}`}>
                  Chat a little first — then wrap up to see what changed.
                </p>
              )}
            </div>
          )}

          {/* Completion */}
          {applied && rec && (
            <div className="card mt-4 animate-risein p-6">
              {group && (
                <div className="mb-3 flex gap-2">
                  {cast.map((c) => (
                    <BuddyFace key={c.id} speaker={c.id} emotion="cheer" size={64} />
                  ))}
                </div>
              )}
              <p className="label-eyebrow">Your idea evolved</p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-ink">Where to next?</h2>
              <p className="mt-1 text-navy/70">
                The biggest remaining uncertainty is{" "}
                <span className="font-medium text-ink">{rec.uncertaintyLabel.toLowerCase()}</span>. {rec.reason}
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href={`/idea/${idea.id}/talk/${rec.primary.id}`} className="btn-primary">
                  {rec.primary.emoji} Talk to {callName(rec.primary)}
                </Link>
                <Link href={`/idea/${idea.id}`} className="btn-ghost">
                  Back to the Observatory
                </Link>
              </div>
            </div>
          )}
        </section>
      </div>

      {!arrived && env.arrival && <ArrivalScene arrival={env.arrival} onEnter={() => setArrived(true)} />}

      {result && (
        <BeforeAfter result={result} personaName={persona.name} onApply={applyResult} onDiscard={() => setResult(null)} />
      )}
    </main>
  );
}

/** The room itself: a full-bleed photo, softened so the chat stays readable. */
function Backdrop({ src }: { src: string }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-b from-warmbg/10 via-warmbg/25 to-warmbg/60" />
    </div>
  );
}

/** "Ding-dong" — your friends at the door. Let them in to start. */
function ArrivalScene({
  arrival,
  onEnter,
}: {
  arrival: NonNullable<PersonaEnvironment["arrival"]>;
  onEnter: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);

  function enter() {
    if (leaving) return;
    setLeaving(true);
    setTimeout(onEnter, prefersReducedMotion() ? 0 : 600);
  }

  useEffect(() => {
    button.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") enter();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="arrival-title"
      className={`fixed inset-0 z-50 overflow-hidden bg-charcoal transition-all duration-500 ${
        leaving ? "scale-105 opacity-0" : "opacity-100"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={arrival.image} alt={arrival.alt} className="absolute inset-0 h-full w-full animate-kenburns object-cover object-[45%_center]" />
      <div className="absolute inset-0 bg-gradient-to-t from-charcoal/85 via-charcoal/25 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-2xl px-6 pb-10 text-center text-paper sm:pb-16">
        <p id="arrival-title" className="animate-risein font-display text-4xl font-semibold sm:text-5xl">
          {arrival.title}
        </p>
        <p className="mt-3 animate-risein text-lg text-paper/85 text-balance" style={{ animationDelay: "0.15s" }}>
          {arrival.subtitle}
        </p>
        <button
          ref={button}
          onClick={enter}
          className="btn-primary mt-7 animate-risein !px-7 !py-3 text-base"
          style={{ animationDelay: "0.3s" }}
        >
          <span aria-hidden>🚪</span> {arrival.action}
        </button>
      </div>
    </div>
  );
}

/** Render chat-style *emphasis* and **bold** as real formatting (React nodes, never raw HTML). */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (/^\*\*[^*\n]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
        if (/^\*[^*\n]+\*$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

function isSameSpeaker(a: ChatMessage, b: ChatMessage): boolean {
  return a.role === b.role && a.role === "persona" && (a.speaker ?? "") === (b.speaker ?? "");
}

function BuddyFace({
  speaker,
  emotion,
  size,
  className,
}: {
  speaker: string;
  emotion?: string;
  size: number;
  /** Responsive size classes; when given they override the fixed pixel size. */
  className?: string;
}) {
  const c = CAST_BY_ID[speaker];
  return (
    <div
      className={`shrink-0 overflow-hidden rounded-full ${className ?? ""}`}
      style={{ ...(className ? {} : { width: size, height: size }), backgroundColor: token(c?.token ?? "stone").soft }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={`${speaker}-${emotion}`}
        src={buddySprite(speaker, emotion)}
        alt={`${c?.name ?? "Buddy"} looking ${emotion ?? "happy"}`}
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full animate-risein object-cover object-top"
      />
    </div>
  );
}

function TypingIndicator({
  persona,
  speaker,
  group,
  dark,
}: {
  persona: PersonaDefinition;
  speaker?: string;
  group: boolean;
  dark: boolean;
}) {
  const who = speaker ? CAST_BY_ID[speaker] : undefined;
  const label = who
    ? `${who.name} is typing…`
    : group
      ? `${BUDDY_CAST.map((c) => c.name).join(" & ")} are typing…`
      : `${persona.name} is typing…`;
  return (
    <div className="flex items-end gap-3" aria-label={label}>
      {group && who ? (
        <BuddyFace speaker={who.id} emotion="think" size={40} />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warmbg text-lg" aria-hidden>
          {persona.emoji}
        </div>
      )}
      <div>
        <p className={`mb-1 text-xs ${dark ? "text-paper/60" : "text-navy/50"}`}>{label}</p>
        <div className={`flex w-fit gap-1 rounded-2xl px-4 py-3 ${dark ? "bg-white/10" : "bg-paper shadow-card"}`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-2 w-2 animate-breathe rounded-full bg-indigo" style={{ animationDelay: `${i * 0.2}s` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  persona,
  dark,
  continued,
}: {
  message: ChatMessage;
  persona: PersonaDefinition;
  dark: boolean;
  continued: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="flex animate-risein justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo px-4 py-2.5 text-paper">
          {message.content}
        </div>
      </div>
    );
  }
  if (message.role === "system") {
    return (
      <div className="mx-auto max-w-[92%] animate-risein whitespace-pre-wrap rounded-xl border border-teal/30 bg-teal-soft/60 px-4 py-2.5 text-sm text-ink/85">
        {message.content}
      </div>
    );
  }

  const buddy = message.speaker ? CAST_BY_ID[message.speaker] : undefined;
  if (buddy) {
    const t = token(buddy.token);
    return (
      <div className="flex animate-risein items-end gap-3">
        {/* Every line gets its own face — expressions change with what's being said. */}
        <BuddyFace speaker={buddy.id} emotion={message.emotion} size={44} />
        <div className="max-w-[85%]">
          {!continued && (
            <p className="mb-1 text-xs font-semibold" style={{ color: t.ink }}>
              {buddy.name}
            </p>
          )}
          <div
            className="whitespace-pre-wrap rounded-2xl rounded-bl-md border px-4 py-2.5 text-ink shadow-card"
            style={{ backgroundColor: "#FFFDF8", borderColor: `${t.base}33` }}
          >
            <Inline text={message.content} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex animate-risein gap-3">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg ${continued ? "invisible" : "bg-warmbg"}`}
        aria-hidden
      >
        {persona.emoji}
      </div>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-md px-4 py-2.5 ${
          dark ? "bg-white/10 text-paper" : "bg-paper text-ink shadow-card"
        }`}
      >
        <Inline text={message.content} />
      </div>
    </div>
  );
}

function sysMsg(content: string): ChatMessage {
  return { id: uid("m"), role: "system", content, createdAt: now() };
}

function emptyResult(): InvestigationResult {
  return {
    before: "",
    after: "Your understanding shifted a little through the conversation.",
    changes: ["The conversation surfaced things worth carrying forward."],
    newEvidence: [],
    newAssumptions: [],
    newUnknowns: [],
    resolvedUnknowns: [],
    newRisks: [],
    dimensionUpdates: [],
    sources: [],
  };
}
