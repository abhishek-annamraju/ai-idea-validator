"use client";

import { AttachButton, AttachmentChips, DocChips, readingNote } from "@/components/Attach";
import { useDocAttach } from "@/lib/useDocAttach";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BackLink } from "@/components/atoms";
import { MyNotes } from "@/components/Notes";
import { QuickSummary } from "@/components/QuickSummary";
import { Nex } from "@/components/Companion";
import { nexNotePose } from "@/lib/nex";
import { BeforeAfter } from "@/components/BeforeAfter";
import { useIdeaStore } from "@/lib/store";
import { useVoiceInput } from "@/lib/useVoiceInput";
import { VoiceButton, VoiceNote } from "@/components/VoiceButton";
import { converse, pickSme, research } from "@/lib/client";
import { ideaToSnapshot, type ConversationSuggestion } from "@/lib/conversation/contract";
import { recommendNext } from "@/lib/recommend";
import { BuddyFace, Inline, prefersReducedMotion } from "@/components/ChatBits";
import { HangoutStage } from "@/components/HangoutStage";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { ObservatoryPhone } from "@/components/ObservatoryPhone";
import { castAs } from "@/lib/buddies";
import { isInvestigatorId, specIdOf, type InvestigatorSpec } from "@/lib/investigators";
import { CastNamesProvider, useCastLookup } from "@/components/CastNames";
import { TableNotes } from "@/components/TableNotes";
import { PeoplePicker } from "@/components/PeoplePicker";
import { resumableConversation } from "@/lib/conversation/resume";
import { FIRST_LINE_PAUSE, beatAfter, speakDuration } from "@/lib/hangout";
import { token } from "@/lib/palette";
import { uid, now } from "@/lib/id";
import { callName, getPersona, type PersonaDefinition, type PersonaEnvironment } from "@/lib/personas";
import type { ChatMessage, FounderThesis, FounderUnknown, Idea, InvestigationResult, PitchVersion, SmePerspective, Source, TableNote } from "@/lib/types";
import { setUsageTag } from "@/lib/usageTags";

/**
 * A conversation that feels human, not like a form. One-on-one personas text:
 * replies arrive one message at a time behind a typing indicator. The people
 * you meet in person (your buddies at your place, Remy at the café) are *in the
 * room*: they talk in speech bubbles at speaking pace, their faces change with
 * every line, and whoever isn't talking reacts. Either way you can cut in
 * whenever you like.
 */

/** How long a line "takes to type" — enough to feel human, never sluggish. */
function typingDelay(text: string): number {
  if (prefersReducedMotion()) return 0;
  return Math.min(2000, 550 + text.length * 14);
}

/** An unfinished conversation with this persona (or one of its old aliases), if any. */
function findOpenConversation(idea: Idea, persona: PersonaDefinition) {
  return resumableConversation(idea, persona);
}

export function ConversationExperience({ idea, persona }: { idea: Idea; persona: PersonaDefinition }) {
  return (
    <CastNamesProvider names={persona.castNames}>
      <Conversation idea={idea} persona={persona} />
    </CastNamesProvider>
  );
}

function Conversation({ idea, persona }: { idea: Idea; persona: PersonaDefinition }) {
  const startConversation = useIdeaStore((s) => s.startConversation);
  const appendMessages = useIdeaStore((s) => s.appendMessages);
  const concludeConversation = useIdeaStore((s) => s.concludeConversation);
  const markThreadRead = useIdeaStore((s) => s.markThreadRead);

  const group = Boolean(persona.cast?.length);
  const cast = (persona.cast ?? []).map((id) => castAs(id, persona.castNames)!).filter(Boolean);

  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  /** How many of `messages` are on screen; the rest are still being "typed". */
  const [shown, setShown] = useState(0);
  const [awaiting, setAwaiting] = useState(false); // waiting on the network
  const env = persona.environment;
  // A fresh visit starts at the front door; resuming drops you straight back in.
  const [arrived, setArrived] = useState(() => !env.arrival || Boolean(findOpenConversation(idea, persona)));
  // You're with them now: their earlier texts don't need reading.
  useEffect(() => {
    if (arrived) markThreadRead(idea.id, persona.id);
  }, [arrived, idea.id, persona.id, markThreadRead]);
  const [notices, setNotices] = useState<string[]>([]);
  const [input, setInput] = useState("");
  // Documents shared with the next message (3 at most): they go onto the idea, so every chat has them.
  const docs = useDocAttach({ ideaId: idea.id, via: persona.id, perMessage: true, ideaText: `${idea.structure.headline}. ${idea.structure.problem}` });
  // "Investigate →" from the Structured tab: the question is waiting in your box, ready to send.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    if (q) setInput(q.slice(0, 500));
  }, []);
  const [result, setResult] = useState<InvestigationResult | null>(null);
  const [applied, setApplied] = useState(false);
  const [researching, setResearching] = useState(false);
  /** A natural stopping point they raised (someone else could help, or we're circling). Only ever an offer. */
  const [suggestion, setSuggestion] = useState<ConversationSuggestion | null>(null);
  const [offerReady, setOfferReady] = useState(false);
  /** "Talk to someone else": everyone, as cards. */
  const [picker, setPicker] = useState(false);
  const stagedEvidence = useRef<Source[]>([]);
  // The Investor Team's napkin: what's tracked at the table, and the pitch as it evolves.
  const [tableNotes, setTableNotes] = useState<TableNote[]>(() => findOpenConversation(idea, persona)?.notes ?? []);
  const [pitches, setPitches] = useState<PitchVersion[]>(() => findOpenConversation(idea, persona)?.pitches ?? []);
  const appendTableState = useIdeaStore((s) => s.appendTableState);
  // The Potential Cofounders also keep founder unknowns and a founder thesis.
  const [unknowns, setUnknowns] = useState<FounderUnknown[]>(() => findOpenConversation(idea, persona)?.unknowns ?? []);
  const [thesis, setThesis] = useState<FounderThesis>(() => findOpenConversation(idea, persona)?.thesis ?? {});
  const tableRef = useRef({ notes: tableNotes, pitch: pitches[pitches.length - 1]?.text ?? "", unknowns, thesis });
  tableRef.current = { notes: tableNotes, pitch: pitches[pitches.length - 1]?.text ?? "", unknowns, thesis };
  const tableState = () =>
    persona.table
      ? { notes: tableRef.current.notes, pitch: tableRef.current.pitch, unknowns: tableRef.current.unknowns, thesis: tableRef.current.thesis }
      : undefined;

  const started = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dark = persona.environment.dark ?? false;
  // This conversation gets everything learned so far (only the one you chose to have).
  const base = useMemo(() => ideaToSnapshot(idea, { withKnowledge: true }), [idea]);
  // The SME is a role, not a fixed character: whose lived experience she brings is chosen per idea.
  const setConversationSme = useIdeaStore((s) => s.setConversationSme);
  const [sme, setSme] = useState<SmePerspective | null>(() => findOpenConversation(idea, persona)?.sme ?? null);
  const smeRef = useRef<SmePerspective | null>(sme);
  const snapshotNow = () => (smeRef.current ? { ...base, sme: { role: smeRef.current.role, experience: smeRef.current.experience } } : base);
  // Token usage is counted per idea, conversation and persona (see /admin); voice notes on this page too.
  const usageTag = (sessionId: string | null | undefined) => ({ ideaId: idea.id, ideaTitle: idea.structure.headline, sessionId: sessionId ?? undefined, persona: persona.id });
  useEffect(() => {
    setUsageTag(usageTag(convId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea.id, idea.structure.headline, convId, persona.id]);

  // Speak → it's written down first (gpt-transcribe when configured) → then it's
  // your turn, sent on to Claude like anything you'd type.
  const speech = useVoiceInput((t, isFinal, engine) => {
    if (!isFinal) return;
    if (engine === "openai") voiceTurn.current(t);
    else setInput((p) => (p ? `${p} ${t}`.replace(/\s+/g, " ") : t));
  });
  const voiceTurn = useRef<(t: string) => void>(() => {});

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
    const id = startConversation(idea.id, persona.id, isInvestigatorId(persona.id) ? persona.name : undefined);
    setConvId(id);
    if (!persona.domainAdaptive) {
      void request("open", [], id);
      return;
    }
    // Who she is here: asked for by name ("?as=a nurse"), or whose lived reality would change the idea most.
    void (async () => {
      setAwaiting(true);
      const asked = new URLSearchParams(window.location.search).get("as")?.trim();
      const earlier = [...idea.conversations].reverse().find((c) => c.personaId === persona.id && c.sme)?.sme;
      const picked: SmePerspective | null = asked
        ? {
            role: asked,
            experience: earlier?.alternates.find((a) => a.role === asked)?.lens ?? "",
            why: "",
            alternates: [earlier?.role ? { role: earlier.role, lens: "the first perspective" } : null, ...(earlier?.alternates ?? [])]
              .filter((a): a is { role: string; lens: string } => Boolean(a && a.role !== asked))
              .slice(0, 3),
          }
        : await pickSme(base, usageTag(id));
      if (picked) {
        smeRef.current = picked;
        setSme(picked);
        setConversationSme(idea.id, id, picked);
      }
      await request("open", [], id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reveal queued lines one at a time, each behind its own typing indicator —
  // but only once you've let everyone in (the opening loads behind the door scene).
  // In person, a line lands right away and the *next* one waits until it's been said.
  const pending = messages[shown];
  const beat = useRef({ at: 0, wait: 0 });
  useEffect(() => {
    if (!pending || !arrived) return;
    if (pending.role !== "persona") {
      setShown((n) => n + 1);
      return;
    }
    const reduced = prefersReducedMotion();
    const delay = group
      ? Math.max(reduced ? 0 : FIRST_LINE_PAUSE, beat.current.at + beat.current.wait - Date.now())
      : typingDelay(pending.content);
    const t = setTimeout(() => {
      if (group) beat.current = { at: Date.now(), wait: reduced ? 0 : beatAfter(pending.content) };
      setShown((n) => n + 1);
    }, delay);
    return () => clearTimeout(t);
  }, [pending, arrived, group]);

  const revealing = shown < messages.length;
  const typingLine = revealing && pending?.role === "persona" ? pending : null;

  useEffect(() => {
    setOfferReady(false);
    if (!suggestion || revealing) return;
    const lastLine = messages[messages.length - 1];
    const t = setTimeout(
      () => setOfferReady(true),
      prefersReducedMotion() ? 0 : speakDuration(lastLine?.content ?? "") + 900,
    );
    return () => clearTimeout(t);
  }, [suggestion, revealing, messages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [shown, awaiting]);

  function commit(newMsgs: ChatMessage[], id = convId) {
    setMessages((prev) => [...prev, ...newMsgs]);
    if (id) appendMessages(idea.id, id, newMsgs);
  }

  async function request(action: "open" | "reply" | "farewell", history: ChatMessage[], id = convId) {
    setAwaiting(true);
    try {
      const res = await converse({ action, personaId: persona.id, idea: snapshotNow(), messages: history, table: tableState(), investigator: investigatorOf(persona.id) }, usageTag(id));
      if (res.notices?.length) setNotices((n) => [...new Set([...n, ...res.notices!])]);
      commit(res.messages ?? [], id);
      if (res.table && (res.table.notes.length || res.table.pitch || res.table.unknowns?.length || res.table.thesis)) {
        const { notes: added, pitch, unknowns: changed, thesis: filled } = res.table;
        setTableNotes((prev) => [...prev, ...added]);
        if (pitch?.text) setPitches((prev) => [...prev, { ...pitch, createdAt: now() }]);
        if (changed?.length)
          setUnknowns((prev) => {
            const next = [...prev];
            for (const u of changed) {
              const at = next.findIndex((x) => x.id === u.id);
              if (at >= 0) next[at] = u;
              else next.push(u);
            }
            return next;
          });
        if (filled) setThesis((prev) => ({ ...prev, ...filled }));
        if (id) appendTableState(idea.id, id, added, pitch, { unknowns: changed, thesis: filled });
      }
      setSuggestion(res.suggestion ?? null);
    } catch {
      commit([sysMsg("Hmm, the connection dropped for a sec — say that again?")], id);
    } finally {
      setAwaiting(false);
    }
  }

  async function send(said?: string) {
    const typed = (said ?? input).trim();
    // Nothing goes out until every attached document has been read.
    if (awaiting || docs.reading) return;
    const attachments = docs.take();
    const text = typed || (attachments.length ? `I've shared ${attachments.length === 1 ? "a document" : "some documents"}: have a look.` : "");
    if (!text) return;
    speech.cancel();
    setSuggestion(null);
    // Cutting in mid-reply is fine: finish showing what was already said, then you speak.
    const history = [...messages];
    const userMsg: ChatMessage = { id: uid("m"), role: "user", content: text, ...(attachments.length ? { attachments } : {}), createdAt: now() };
    setShown(history.length + 1);
    beat.current = { at: 0, wait: 0 };
    commit([userMsg]);
    setInput("");
    await request("reply", [...history, userMsg]);
  }

  // Heading off on purpose: say so, hear their goodbyes, then the parting scene.
  const farewell = env.farewell;
  // Once you've said goodbye you've left: the doorstep scene stays until you head somewhere else.
  const [leaving, setLeaving] = useState<"no" | "saying" | "scene">("no");
  const [discarded, setDiscarded] = useState(false);
  async function sayGoodbye() {
    if (!farewell || awaiting || leaving !== "no") return;
    speech.cancel();
    const history = [...messages];
    const userMsg: ChatMessage = { id: uid("m"), role: "user", content: farewell.userLine, createdAt: now() };
    setShown(history.length + 1);
    beat.current = { at: 0, wait: 0 };
    commit([userMsg]);
    setInput("");
    setLeaving("saying");
    await request("farewell", [...history, userMsg]);
  }
  // A spoken turn goes straight out (with anything you'd already typed in front of it);
  // if they're mid-reply or you're on your way out, it waits in the box for you.
  voiceTurn.current = (t: string) => {
    const said = [input.trim(), t].filter(Boolean).join(" ");
    if (awaiting || leaving !== "no") setInput(said);
    else void send(said);
  };

  // Once their goodbyes have been said (and had a moment to land), cut to the doorstep.
  const goodbyesSaid = leaving === "saying" && !awaiting && shown >= messages.length && messages[messages.length - 1]?.role !== "user";
  useEffect(() => {
    if (!goodbyesSaid) return;
    const lastLine = messages[messages.length - 1];
    const t = setTimeout(() => setLeaving("scene"), prefersReducedMotion() ? 0 : Math.min(6000, beatAfter(lastLine?.content ?? "")));
    return () => clearTimeout(t);
  }, [goodbyesSaid, messages]);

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
      commit([sysMsg("The search didn't complete, so I won't guess. I'll leave this as Unknown.")]);
    } finally {
      setResearching(false);
    }
  }

  async function wrapUp() {
    if (awaiting) return;
    setShown(messages.length);
    setAwaiting(true);
    try {
      const res = await converse({ action: "conclude", personaId: persona.id, idea: snapshotNow(), messages, table: tableState(), investigator: investigatorOf(persona.id) }, usageTag(convId));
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

  const visible = messages.slice(0, shown);
  const userTyping = input.trim().length > 0 && !awaiting && !revealing;
  const rec = applied ? recommendNext(useIdeaStore.getState().ideas[idea.id] ?? idea) : null;
  const canWrapUp = messages.some((m) => m.role === "user");

  const noticeBox =
    notices.length > 0 ? (
      <div
        className={`mb-4 rounded-xl border p-3 text-sm ${
          dark ? "border-white/15 bg-white/5 text-paper/80" : "border-amber/40 bg-amber-soft/80 text-ink/80 backdrop-blur"
        }`}
      >
        {notices.map((n, i) => (
          <p key={i} className="flex gap-2">
            <span aria-hidden>🛈</span>
            {n}
          </p>
        ))}
      </div>
    ) : null;

  const composer = !applied ? (
    <div
      className={`relative mt-4 rounded-2xl border p-3 ${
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
        placeholder={persona.table ? "Say something to the table…" : group ? `Say something to ${cast.map((c) => c.name).join(" & ")}…` : `Talk to ${persona.name}…`}
        rows={group ? 1 : 2}
        className={`w-full resize-none bg-transparent p-2 outline-none ${
          dark ? "text-paper placeholder:text-paper/40" : "text-ink placeholder:text-navy/35"
        }`}
        aria-label={`Message to ${persona.name}`}
      />
      {docs.pending.length > 0 && (
        <div className="px-2 pb-1">
          <DocChips docs={docs.pending} onRemove={docs.remove} dark={dark} />
        </div>
      )}
      {(docs.error || docs.reading) && (
        <p role={docs.error ? "alert" : undefined} className={`px-2 pb-1 text-xs ${docs.error ? "text-coral" : dark ? "text-paper/60" : "text-navy/55"}`}>
          {docs.error ?? `${readingNote(docs.pending)} Sending once they're read.`}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <VoiceButton voice={speech} compact dark={dark} stopLabel={group ? "done, say it" : "done, send"} disabled={leaving !== "no"} />
          <AttachButton onPick={docs.pick} compact dark={dark} disabled={leaving !== "no" || docs.full || docs.pending.length >= 3} />
          <QuickSummary idea={idea} persona={persona} messages={visible} dark={dark} disabled={awaiting || leaving !== "no"} />
          {farewell && canWrapUp && leaving === "no" && (
            <button
              onClick={() => void sayGoodbye()}
              disabled={awaiting}
              className="btn !py-2 border border-amber/50 bg-amber-soft text-[#7A5418] hover:bg-amber/25"
            >
              {farewell.button}
            </button>
          )}
          <button
            onClick={wrapUp}
            disabled={!canWrapUp || awaiting || leaving === "saying"}
            className={`btn !py-2 ${dark ? "text-paper/80 hover:bg-white/10" : "text-navy/70 hover:bg-stone/60"}`}
          >
            <span className="sm:hidden">Wrap up</span>
            <span className="hidden sm:inline">Wrap up &amp; see what changed</span>
          </button>
        </div>
        <button onClick={() => void send()} disabled={(!input.trim() && !docs.pending.length) || awaiting || docs.reading || leaving !== "no"} className="btn-primary !py-2">
          {docs.reading ? "Reading…" : group ? "Say it" : "Send"}
        </button>
      </div>
      <VoiceNote voice={speech} dark={dark} />
      {!canWrapUp && (
        <p className={`px-2 pt-2 text-xs ${dark ? "text-paper/50" : "text-navy/45"}`}>
          {group ? "Talk it through a little first — then wrap up to see what changed." : "Chat a little first — then wrap up to see what changed."}
        </p>
      )}
    </div>
  ) : null;

  // If you left to meet someone, they're the obvious next step.
  const nextUp = leaving !== "no" && farewell?.next ? getPersona(farewell.next) : undefined;
  const completion =
    applied && rec && leaving === "no" ? (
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
          {nextUp ? (
            <Link href={`/idea/${idea.id}/talk/${nextUp.id}`} className="btn-primary">
              {nextUp.emoji} Go meet {callName(nextUp)}
            </Link>
          ) : (
            <Link href={`/idea/${idea.id}/talk/${rec.primary.id}`} className="btn-primary">
              {rec.primary.emoji} Talk to {callName(rec.primary)}
            </Link>
          )}
          <button onClick={() => setPicker(true)} className="btn-ghost">
            Someone else…
          </button>
          <Link href={`/idea/${idea.id}`} className="btn-ghost">
            Back to the Observatory
          </Link>
        </div>
      </div>
    ) : null;

  // You've left and dealt with what changed: where next, right there on the doorstep.
  const leftAndDone = leaving === "scene" && !result && (applied || discarded);
  const leaveNext = leftAndDone ? (
    <div className="mx-auto max-w-md animate-risein rounded-3xl bg-paper/95 p-6 text-left text-ink shadow-lift">
      <p className="label-eyebrow">{applied ? "Your idea evolved" : "Nothing saved"}</p>
      <h2 className="mt-1 font-display text-2xl font-semibold">Where to next?</h2>
      <p className="mt-1 text-sm text-navy/70">
        {applied && rec ? (
          <>
            The biggest remaining uncertainty is <span className="font-medium text-ink">{rec.uncertaintyLabel.toLowerCase()}</span>. {rec.reason}
          </>
        ) : (
          "Nothing from this chat was saved to your idea."
        )}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {nextUp ? (
          <Link href={`/idea/${idea.id}/talk/${nextUp.id}`} className="btn-primary">
            {nextUp.emoji} Off to meet {callName(nextUp)} →
          </Link>
        ) : (
          rec && (
            <Link href={`/idea/${idea.id}/talk/${rec.primary.id}`} className="btn-primary">
              {rec.primary.emoji} Talk to {callName(rec.primary)}
            </Link>
          )
        )}
        <button onClick={() => setPicker(true)} className="btn-ghost">
          Someone else…
        </button>
        <Link href={`/idea/${idea.id}`} className="btn-ghost">
          Back to the Observatory
        </Link>
      </div>
      {sme?.alternates.length ? (
        <div className="mt-4 border-t border-stone/60 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy/55">Hear another perspective</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {sme.alternates.map((a) => (
              <a key={a.role} href={`/idea/${idea.id}/talk/${persona.id}?as=${encodeURIComponent(a.role)}`} className="btn-ghost !py-1.5 text-sm">
                {callName(persona)} as {a.role}
                {a.lens ? <span className="text-navy/55"> · {a.lens}</span> : null} →
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  ) : null;

  // They noticed a natural stopping point. You decide: keep going, see what changed, or go elsewhere.
  // (Offered once they've finished saying it, not mid-sentence.)
  const elsewhere = (() => {
    if (!suggestion) return undefined;
    if (suggestion.kind === "refer" && suggestion.personaId) return getPersona(suggestion.personaId);
    const r = recommendNext(idea);
    return r.primary.id !== persona.id ? r.primary : r.alternates.find((p) => p.id !== persona.id);
  })();
  const speakerName = group ? cast.map((c) => c.name).join(" & ") : persona.name;
  const offer =
    suggestion && offerReady && !revealing && !awaiting && !applied && leaving === "no" ? (
      <div
        role="group"
        aria-label="A good place to pause"
        className="animate-risein rounded-2xl border border-amber/40 bg-amber-soft/95 p-3 shadow-card backdrop-blur"
      >
        <p className="px-1 text-sm text-ink/85">
          {suggestion.kind === "refer" && elsewhere ? (
            <>
              <span aria-hidden>🧭 </span>
              {speakerName} thinks <span className="font-semibold">{personaLabel(elsewhere)}</span> could help more with:{" "}
              <span className="italic">&ldquo;{suggestion.reason}&rdquo;</span>
            </>
          ) : (
            <>
              <span aria-hidden>⏸️ </span>
              {suggestion.reason} A good moment to pause, if you like.
            </>
          )}
        </p>
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <button onClick={() => setSuggestion(null)} className="btn-ghost !py-1.5 text-sm">
            Keep talking
          </button>
          <button onClick={() => void wrapUp()} className="btn-ghost !py-1.5 text-sm">
            See what changed
          </button>
          {elsewhere ? (
            <Link href={`/idea/${idea.id}/talk/${elsewhere.id}`} className="btn-primary !py-1.5 text-sm">
              Talk to {personaLabel(elsewhere)} →
            </Link>
          ) : (
            <button onClick={() => setPicker(true)} className="btn-primary !py-1.5 text-sm">
              Talk to someone else →
            </button>
          )}
        </div>
      </div>
    ) : null;

  const overlays = (
    <>
      {picker && <PeoplePicker idea={idea} current={persona.id} onClose={() => setPicker(false)} />}
      {/* your phone comes with you: texts (and their notifications) arrive here too */}
      {arrived && <ObservatoryPhone idea={idea} variant="pocket" />}
      {!arrived && env.arrival && <ArrivalScene arrival={env.arrival} onEnter={() => setArrived(true)} />}
      {leaving === "scene" && farewell && (
        <FarewellScene
          farewell={farewell}
          goodbyes={messages
            .slice(messages.map((m) => m.role === "user" && m.content === farewell.userLine).lastIndexOf(true) + 1)
            .filter((m) => m.role === "persona")}
          busy={awaiting && !result}
          onContinue={() => void wrapUp()}
          after={leftAndDone ? leaveNext : undefined}
        />
      )}
      {result && (
        <BeforeAfter
          result={result}
          personaName={persona.name}
          feedback={{ personaId: persona.id, personaName: persona.name, ideaId: idea.id, ideaTitle: idea.structure.headline, sessionId: convId ?? undefined }}
          onApply={applyResult}
          discardLabel={leaving !== "no" ? "Not now, don't update" : undefined}
          onDiscard={() => {
            setResult(null);
            if (leaving !== "no") setDiscarded(true);
          }}
        />
      )}
    </>
  );

  // The Investor Team's napkin: beside the table on a laptop, a drawer under it on a phone.
  const napkin = persona.table ? <TableNotes notes={tableNotes} pitches={pitches} awaiting={awaiting} original={idea.rawInput} cast={persona.cast ?? []} unknowns={unknowns} thesis={thesis} /> : null;

  // Your buddies are in the room: a stage, not a chat log.
  if (group) {
    return (
      <main className="relative min-h-dvh" style={{ background: env.gradient }}>
        {env.backdropImage ? <SceneBackdrop src={env.backdropImage} /> : null}
        <div
          className={`relative z-10 mx-auto px-4 pb-10 pt-4 sm:px-8 sm:pt-5 ${
            persona.table ? "max-w-7xl lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6" : "max-w-5xl"
          }`}
        >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-block rounded-full bg-paper/85 pr-3 shadow-card backdrop-blur">
              <BackLink href={`/idea/${idea.id}`}>Observatory</BackLink>
            </div>
            <div className="flex items-center gap-2">
              <p className="hidden rounded-full bg-paper/80 px-3 py-1 text-xs text-navy/70 shadow-card backdrop-blur lg:block">
                {env.icon && <span aria-hidden>{env.icon} </span>}
                {env.name} · <span className="italic">{env.description}</span>
              </p>
              <MyNotes idea={idea} />
            </div>
          </div>
          <h1 className="sr-only">
            {persona.name}: {persona.role}
          </h1>
          {sme && (
            <div className="mt-3 rounded-2xl bg-paper/85 px-4 py-2.5 shadow-card backdrop-blur">
              <p className="text-sm text-ink">
                <span className="font-semibold">{callName(persona)}</span> · today as <span className="font-medium italic">{sme.role}</span>
                {sme.experience && <span className="text-navy/65"> — {sme.experience}</span>}
              </p>
              {sme.why && <p className="mt-0.5 text-xs text-navy/65">{sme.why}</p>}
            </div>
          )}

          <div className="mt-3">{noticeBox}</div>
          <HangoutStage
            castIds={cast.map((c) => c.id)}
            visible={visible}
            awaiting={awaiting && !result}
            userTyping={userTyping}
            place={env.name.toLowerCase()}
          />

          {/* Always within reach, however tall the conversation gets */}
          <div className="sticky bottom-0 z-30 -mx-4 px-4 pb-3 sm:-mx-8 sm:px-8 [&>div]:mt-3">
            {offer}
            {composer}
          </div>
          {persona.research && (
            <button onClick={runResearch} disabled={researching} className="btn-ghost mt-2 bg-paper/85 backdrop-blur">
              {researching ? "Searching…" : "🔎 Run a quick web search on this"}
            </button>
          )}
          {napkin && (
            <details className="group mt-3 rounded-2xl border border-white/50 bg-paper/90 shadow-card backdrop-blur lg:hidden">
              <summary className="cursor-pointer list-none rounded-2xl px-4 py-3 text-sm font-medium text-navy/75">
                {persona.cast?.includes("arin") ? (
                  <>
                    <span aria-hidden>🌃</span> The napkin: founder thesis &amp; unknowns ({unknowns.filter((u) => u.status === "open").length}){" "}
                  </>
                ) : (
                  <>
                    <span aria-hidden>📝</span> The napkin: your pitch &amp; what&apos;s tracked ({tableNotes.length}){" "}
                  </>
                )}
                <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
              </summary>
              <div className="border-t border-stone/60 p-3">{napkin}</div>
            </details>
          )}
          {completion}
          <Transcript messages={visible} persona={persona} dark={dark} />
        </div>
        {napkin && (
          <aside aria-label="The napkin" className="hidden lg:block">
            <div className="sticky top-4 mt-12 max-h-[calc(100dvh-2rem)] overflow-hidden rounded-3xl border border-white/50 bg-paper/95 p-4 shadow-lift backdrop-blur">
              {napkin}
            </div>
          </aside>
        )}
        </div>
        {overlays}
      </main>
    );
  }

  return (
    <main className="relative min-h-dvh transition-colors" style={{ background: env.gradient }}>
      {env.backdropImage ? <SceneBackdrop src={env.backdropImage} /> : null}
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
          <div className="flex items-center justify-between gap-2">
            <div className={env.backdropImage ? "inline-block rounded-full bg-paper/85 pr-3 shadow-card backdrop-blur" : ""}>
              <BackLink href={`/idea/${idea.id}`}>
                <span className={dark ? "text-paper/80" : ""}>Observatory</span>
              </BackLink>
            </div>
            <MyNotes idea={idea} />
          </div>
          <div className={`card mt-3 overflow-hidden ${dark ? "border-white/10 bg-charcoal-light text-paper" : ""}`}>
            <div className="p-4 text-center lg:p-5">
              <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-warmbg text-4xl shadow-inset">
                <span aria-hidden>{persona.emoji}</span>
              </div>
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
            <Nex size={28} emotion={nexNotePose(visible[visible.length - 1]?.emotion, visible[visible.length - 1]?.id ?? "", awaiting)} float={false} />
            <span>Nex is in the corner, quietly taking notes 📝</span>
          </div>
          {noticeBox}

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
            {(typingLine || (awaiting && !revealing)) && <TypingIndicator persona={persona} dark={dark} />}
          </div>

          {composer}
          {completion}
        </section>
      </div>

      {overlays}
    </main>
  );
}

/** Everything said so far, for scrolling back — the stage only shows the moment. */
function Transcript({ messages, persona, dark }: { messages: ChatMessage[]; persona: PersonaDefinition; dark: boolean }) {
  if (messages.length === 0) return null;
  return (
    <details className="group mt-4 rounded-2xl border border-white/50 bg-paper/80 shadow-card backdrop-blur">
      <summary className="cursor-pointer list-none rounded-2xl px-4 py-3 text-sm font-medium text-navy/75 hover:bg-paper">
        <span aria-hidden>📜</span> Conversation so far ({messages.length}){" "}
        <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="scroll-slim max-h-[50dvh] space-y-3 overflow-y-auto border-t border-stone/60 p-4">
        {messages.map((m, i) => (
          <MessageBubble
            key={m.id}
            message={m}
            persona={persona}
            dark={dark}
            continued={i > 0 && isSameSpeaker(messages[i - 1], m)}
          />
        ))}
      </div>
    </details>
  );
}

/** They're off: a parting shot at the door, with their last words. */
export function FarewellScene({
  farewell,
  goodbyes,
  onContinue,
  busy = false,
  after,
}: {
  farewell: NonNullable<PersonaEnvironment["farewell"]>;
  goodbyes: ChatMessage[];
  onContinue: () => void;
  /** Nex is writing up what changed. */
  busy?: boolean;
  /** Where to next, once that's done (replaces the button). */
  after?: React.ReactNode;
}) {
  const button = useRef<HTMLButtonElement | null>(null);
  const castOf = useCastLookup();
  useEffect(() => {
    button.current?.focus();
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label={farewell.title} className="fixed inset-0 z-50 overflow-hidden bg-charcoal">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={farewell.image} alt={farewell.alt} className="absolute inset-0 h-full w-full animate-kenburns object-cover object-[45%_center]" />
      <div className="absolute inset-0 bg-gradient-to-t from-charcoal/90 via-charcoal/20 to-transparent" />
      {/* their last words, over the scene */}
      <div className="absolute inset-x-0 top-6 mx-auto flex max-w-3xl flex-col gap-2 px-5 sm:top-10">
        {goodbyes.map((m, i) => {
          const c = castOf(m.speaker);
          return (
            <p
              key={m.id}
              className={`max-w-[85%] animate-bubblein rounded-3xl border-2 bg-paper/95 px-4 py-2.5 text-ink shadow-lift sm:max-w-[60%] ${
                i % 2 ? "self-end" : "self-start"
              }`}
              style={{ animationDelay: `${0.3 + i * 0.6}s`, borderColor: c ? token(c.token).base : undefined }}
            >
              {c && (
                <span className="block text-[11px] font-semibold uppercase tracking-wide" style={{ color: token(c.token).ink }}>
                  {c.name}
                </span>
              )}
              <Inline text={m.content} />
            </p>
          );
        })}
      </div>
      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-2xl px-6 pb-10 text-center text-paper sm:pb-14">
        {after ?? (
          <>
            <p id="farewell-title" className="animate-risein font-display text-4xl font-semibold sm:text-5xl">
              {farewell.title}
            </p>
            <p className="mt-3 animate-risein text-lg text-paper/85 text-balance" style={{ animationDelay: "0.15s" }}>
              {farewell.subtitle}
            </p>
            <button
              ref={button}
              onClick={onContinue}
              disabled={busy}
              aria-busy={busy}
              className="btn-primary mt-7 animate-risein !px-7 !py-3 text-base disabled:opacity-90"
              style={{ animationDelay: "0.3s" }}
            >
              {busy ? (
                <>
                  <span aria-hidden className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Nex is writing up what changed…
                </>
              ) : (
                farewell.action
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Arriving: "Ding-dong", your friends at the door; Remy, already at his café table; the triplets' office door. */
export function ArrivalScene({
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
      <img
        src={arrival.image}
        alt={arrival.alt}
        className="absolute inset-0 h-full w-full animate-kenburns object-cover"
        style={{ objectPosition: arrival.focus ?? "45% center" }}
      />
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
          <span aria-hidden>{arrival.icon ?? "🚪"}</span> {arrival.action}
        </button>
      </div>
    </div>
  );
}

function isSameSpeaker(a: ChatMessage, b: ChatMessage): boolean {
  return a.role === b.role && a.role === "persona" && (a.speaker ?? "") === (b.speaker ?? "");
}

function TypingIndicator({ persona, dark }: { persona: PersonaDefinition; dark: boolean }) {
  const label = `${persona.name} is typing…`;
  return (
    <div className="flex items-end gap-3" aria-label={label}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warmbg text-lg" aria-hidden>
        {persona.emoji}
      </div>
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
          <AttachmentChips attachments={message.attachments} dark />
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

  const buddy = useCastLookup()(message.speaker);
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

/** "the Economic Buyer", "Remy", "your buddies": how you'd say who someone is mid-sentence. */
function personaLabel(p: PersonaDefinition): string {
  return p.callName ?? p.name.replace(/^The /, "the ");
}

/** An investigator you created travels with each request (who they are lives in your library). */
function investigatorOf(personaId: string): InvestigatorSpec | undefined {
  return isInvestigatorId(personaId) ? useIdeaStore.getState().investigators[specIdOf(personaId)] : undefined;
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
