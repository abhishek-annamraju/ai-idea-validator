"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Companion } from "@/components/Companion";
import { BackLink } from "@/components/atoms";
import { BeforeAfter } from "@/components/BeforeAfter";
import { useIdeaStore } from "@/lib/store";
import { useSpeech } from "@/lib/useSpeech";
import { converse, research } from "@/lib/client";
import { ideaToSnapshot } from "@/lib/conversation/contract";
import { recommendNext } from "@/lib/recommend";
import { uid, now } from "@/lib/id";
import type { PersonaDefinition } from "@/lib/personas";
import type { ChatMessage, Idea, InvestigationResult, Source } from "@/lib/types";

export function ConversationExperience({
  idea,
  persona,
}: {
  idea: Idea;
  persona: PersonaDefinition;
}) {
  const router = useRouter();
  const startConversation = useIdeaStore((s) => s.startConversation);
  const appendMessages = useIdeaStore((s) => s.appendMessages);
  const concludeConversation = useIdeaStore((s) => s.concludeConversation);

  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thinking, setThinking] = useState(false);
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

  // Seed the conversation: resume an open one, or open a fresh one.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const existing = idea.conversations.find(
      (c) => c.personaId === persona.id && !c.endedAt && c.messages.length > 0,
    );
    if (existing) {
      setConvId(existing.id);
      setMessages(existing.messages);
      return;
    }
    const id = startConversation(idea.id, persona.id);
    setConvId(id);
    void openConversation(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-scroll to the latest message.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking]);

  function commit(newMsgs: ChatMessage[], id = convId) {
    setMessages((prev) => [...prev, ...newMsgs]);
    if (id) appendMessages(idea.id, id, newMsgs);
  }

  async function openConversation(id: string) {
    setThinking(true);
    try {
      const res = await converse({ action: "open", personaId: persona.id, idea: snapshot, messages: [] });
      if (res.notices) setNotices(res.notices);
      commit(res.messages ?? [], id);
    } catch {
      commit([sysMsg("I'm having trouble connecting right now — but tell me your thoughts and we'll keep going.")], id);
    } finally {
      setThinking(false);
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || thinking) return;
    speech.stop();
    const userMsg: ChatMessage = { id: uid("m"), role: "user", content: text, createdAt: now() };
    commit([userMsg]);
    setInput("");
    setThinking(true);
    try {
      const res = await converse({
        action: "reply",
        personaId: persona.id,
        idea: snapshot,
        messages: [...messages, userMsg],
      });
      if (res.notices) setNotices(res.notices);
      commit(res.messages ?? []);
    } catch {
      commit([sysMsg("Sorry — I lost the thread there. Say that again?")]);
    } finally {
      setThinking(false);
    }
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
        commit([
          sysMsg(
            `${res.summary || "Here's what I could actually source:"}\n\n${list}\n\nThese are real sources — I've staged them as evidence for when we wrap up.`,
          ),
        ]);
      }
    } catch {
      commit([sysMsg("The search didn't complete, so I won't guess. We'll leave this as Unknown.")]);
    } finally {
      setResearching(false);
    }
  }

  async function wrapUp() {
    if (thinking) return;
    setThinking(true);
    try {
      const res = await converse({
        action: "conclude",
        personaId: persona.id,
        idea: snapshot,
        messages,
      });
      if (res.notices) setNotices((n) => [...new Set([...n, ...(res.notices ?? [])])]);
      let r = res.result ?? emptyResult();
      // Fold any real, staged research sources into the evidence as cited facts.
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
      setThinking(false);
    }
  }

  function applyResult() {
    if (!result || !convId) return;
    concludeConversation(idea.id, convId, persona.id, result);
    setResult(null);
    setApplied(true);
  }

  const rec = applied ? recommendNext(useIdeaStore.getState().ideas[idea.id] ?? idea) : null;
  const canWrapUp = messages.filter((m) => m.role === "user").length >= 1;

  return (
    <main
      className="min-h-dvh transition-colors"
      style={{ background: persona.environment.gradient }}
    >
      {/* floating environment props */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        {persona.environment.props.map((p, i) => (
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

      <div className="relative mx-auto grid max-w-6xl gap-6 px-5 pb-28 pt-8 sm:px-8 lg:grid-cols-[300px_1fr]">
        {/* Character / environment sidebar */}
        <aside className="lg:sticky lg:top-8 lg:self-start">
          <BackLink href={`/idea/${idea.id}`}>
            <span className={dark ? "text-paper/80" : ""}>Observatory</span>
          </BackLink>
          <div className={`card mt-3 overflow-hidden ${dark ? "border-white/10 bg-charcoal-light text-paper" : ""}`}>
            <div className="p-5 text-center">
              <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-warmbg text-4xl shadow-inset">
                <span aria-hidden>{persona.emoji}</span>
              </div>
              <h1 className={`font-display text-xl font-semibold ${dark ? "text-paper" : "text-ink"}`}>
                {persona.name}
              </h1>
              <p className={`text-sm ${dark ? "text-paper/70" : "text-navy/65"}`}>{persona.role}</p>
              <p className={`mt-3 text-sm italic ${dark ? "text-paper/80" : "text-ink/70"}`}>
                &ldquo;{persona.lens}&rdquo;
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {persona.simulated && (
                  <span className="chip bg-terracotta-soft text-terracotta">simulated perspective</span>
                )}
                {persona.research && (
                  <span className="chip bg-teal-soft text-teal">evidence-first</span>
                )}
              </div>
            </div>
            <div className={`border-t px-5 py-3 text-xs ${dark ? "border-white/10 text-paper/60" : "border-stone/70 text-navy/60"}`}>
              <p className="font-semibold uppercase tracking-wide">You&apos;ve entered</p>
              <p className="mt-0.5">{persona.environment.name}</p>
              <p className="mt-1 italic">{persona.environment.description}</p>
            </div>
          </div>

          {persona.research && (
            <button
              onClick={runResearch}
              disabled={researching}
              className="btn-ghost mt-3 w-full"
            >
              {researching ? "Searching…" : "🔎 Run research"}
            </button>
          )}
        </aside>

        {/* Conversation */}
        <section className="min-w-0">
          {notices.length > 0 && (
            <div className={`mb-4 rounded-xl border p-3 text-sm ${dark ? "border-white/15 bg-white/5 text-paper/80" : "border-amber/40 bg-amber-soft/70 text-ink/80"}`}>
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
            className="scroll-slim max-h-[62dvh] space-y-4 overflow-y-auto pr-1"
          >
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} persona={persona} dark={dark} />
            ))}
            {thinking && (
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-warmbg text-lg" aria-hidden>
                  {persona.emoji}
                </div>
                <div className={`flex gap-1 rounded-2xl px-4 py-3 ${dark ? "bg-white/10" : "bg-paper shadow-card"}`}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-2 w-2 animate-breathe rounded-full bg-indigo" style={{ animationDelay: `${i * 0.2}s` }} />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Composer */}
          {!applied && (
            <div className={`mt-4 rounded-2xl border p-3 ${dark ? "border-white/15 bg-charcoal-light" : "border-stone bg-paper shadow-card"}`}>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder={`Talk to ${persona.name}…`}
                rows={2}
                className={`w-full resize-none bg-transparent p-2 outline-none ${dark ? "text-paper placeholder:text-paper/40" : "text-ink placeholder:text-navy/35"}`}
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
                    disabled={!canWrapUp || thinking}
                    className={`btn !py-2 ${dark ? "text-paper/80 hover:bg-white/10" : "text-navy/70 hover:bg-stone/60"}`}
                    title={canWrapUp ? "See what changed" : "Say a little first"}
                  >
                    Wrap up &amp; see what changed
                  </button>
                </div>
                <button onClick={() => void send()} disabled={!input.trim() || thinking} className="btn-primary !py-2">
                  Send
                </button>
              </div>
            </div>
          )}

          {/* Completion */}
          {applied && rec && (
            <div className="card mt-4 animate-risein p-6">
              <p className="label-eyebrow">Your idea evolved</p>
              <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
                Where to next?
              </h2>
              <p className="mt-1 text-navy/70">
                The biggest remaining uncertainty is{" "}
                <span className="font-medium text-ink">{rec.uncertaintyLabel.toLowerCase()}</span>. {rec.reason}
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href={`/idea/${idea.id}/talk/${rec.primary.id}`} className="btn-primary" onClick={() => resetForNav()}>
                  {rec.primary.emoji} Talk to {rec.primary.name.replace(/^(A|The) /, "")}
                </Link>
                <Link href={`/idea/${idea.id}`} className="btn-ghost">
                  Back to the Observatory
                </Link>
              </div>
            </div>
          )}
        </section>
      </div>

      {result && (
        <BeforeAfter
          result={result}
          personaName={persona.name}
          onApply={applyResult}
          onDiscard={() => setResult(null)}
        />
      )}
    </main>
  );

  function resetForNav() {
    // Allow the next persona page (same component) to re-seed.
    started.current = false;
  }
}

function MessageBubble({
  message,
  persona,
  dark,
}: {
  message: ChatMessage;
  persona: PersonaDefinition;
  dark: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo px-4 py-2.5 text-paper">
          {message.content}
        </div>
      </div>
    );
  }
  if (message.role === "system") {
    return (
      <div className="mx-auto max-w-[92%] whitespace-pre-wrap rounded-xl border border-teal/30 bg-teal-soft/60 px-4 py-2.5 text-sm text-ink/85">
        {message.content}
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warmbg text-lg" aria-hidden>
        {persona.emoji}
      </div>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-md px-4 py-2.5 ${
          dark ? "bg-white/10 text-paper" : "bg-paper text-ink shadow-card"
        }`}
      >
        {message.content}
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
    after: "Our understanding shifted a little through the conversation.",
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
