"use client";

import { AttachButton, AttachmentChips, DocChips, readingNote } from "@/components/Attach";
import { useDocAttach } from "@/lib/useDocAttach";
import { withAttachments, type Attachment } from "@/lib/docs";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BackLink } from "@/components/atoms";
import { HighlightToNotes, MyNotes } from "@/components/Notes";
import { Inline, BuddyFace, prefersReducedMotion } from "@/components/ChatBits";
import { HangoutStage } from "@/components/HangoutStage";
import { ArrivalScene, FarewellScene } from "@/components/ConversationExperience";
import { BeforeAfter } from "@/components/BeforeAfter";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { ObservatoryPhone } from "@/components/ObservatoryPhone";
import { VoiceButton, VoiceNote } from "@/components/VoiceButton";
import { FindingCard, ResearcherAvatar, researcherColor, TIER_BADGE } from "@/components/research/bits";
import { useIdeaStore } from "@/lib/store";
import { useVoiceInput } from "@/lib/useVoiceInput";
import { uid, now } from "@/lib/id";
import { speakDuration, FIRST_LINE_PAUSE } from "@/lib/hangout";
import { getPersona } from "@/lib/personas";
import {
  addUserMission,
  bestScanFinding,
  createSession,
  domainStatus,
  droppablePlan,
  estimateRemainingMs,
  formatRemaining,
  investigateRabbitHole,
  meaningfulFindings,
  pauseResearch,
  resumeResearch,
  retrySignalScan,
  planResearch,
  plural,
  postponeRabbitHole,
  progress,
  startResearch,
  topFindings,
  wrapUpResearch,
} from "@/lib/research/director";
import { askTeam, concludeResearch, openMeeting, pullTogether, replyInMeeting, researchCapabilities, type Capabilities } from "@/lib/research/client";
import { RESEARCH_TEAM, RESEARCHER_BY_ID, SIGNAL_SCAN, type ResearcherId } from "@/lib/research/team";
import type { ResearchContradiction, ResearchFinding, ResearchSession, TeamLine } from "@/lib/research/types";
import { PAUSE_LINE, prioritiesFrom, RESEARCH_GOODBYES, RESUME_LINE, RETRY_SCAN_LINE, SPLIT_UP_LINE, type DraftLine } from "@/lib/research/fallback";
import { DIMENSIONS, type ChatMessage, type Idea, type InvestigationResult } from "@/lib/types";
import { setUsageTag } from "@/lib/usageTags";
import { ProblemBriefCard } from "@/components/research/ProblemBrief";

/**
 * Visiting the Research Triplets' office. Like your buddies' place and Remy's
 * café, it's in person: you knock, they wave you in, and the three of them talk
 * with you across their table — faces changing with every line, speech bubbles
 * at speaking pace, no chat log and no "typing". First the meeting: they've read
 * everything, so they don't quiz you; one says in a line what they understood,
 * each lays out her part of the plan, and they ask once whether you'd change
 * anything. Your answer adjusts the plan; then they go to work in the background
 * (you're free to leave; they'll text you) and their board
 * fills in below: the joint signal scan, each triplet's desk, the moments they
 * connect each other's findings, rabbit holes for you to decide on, the top 6,
 * the full investigation. You can talk to them on the stage at any point.
 */

const TRIPLETS = RESEARCH_TEAM.map((r) => r.castId);
const office = getPersona("researcher")!.environment;

/** A beat between lines: say it, then a moment to take it in (a little brisker than the sofa). */
function officeBeat(text: string): number {
  if (prefersReducedMotion()) return 0;
  return Math.min(8000, speakDuration(text) + 1400);
}

/** Before any mission has finished: a first guess per unit of work, by engine (web search is slow). */
function firstGuessPerWeight(caps: Capabilities | null, s: ResearchSession): number {
  if (caps?.live && caps.web) return 35_000;
  if (caps?.live) return 10_000;
  return s.webResearch ? 35_000 : 3_500;
}

/** "About 3 min left", kept fresh while you watch. */
function useEta(session: ResearchSession, caps: Capabilities | null): string | null {
  const [at, setAt] = useState(() => Date.now());
  const active = session.status === "researching" && !session.paused;
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setAt(Date.now()), 5000);
    return () => clearInterval(t);
  }, [active]);
  if (session.status !== "researching") return null;
  if (session.paused) return session.pauseReason === "signal_scan" ? "Waiting for you" : "Paused";
  return formatRemaining(estimateRemainingMs(session, firstGuessPerWeight(caps, session), at));
}

/** "Pause your research, I have some queries" — and back to work when you're done. */
function usePause(idea: Idea, session: ResearchSession) {
  const update = useIdeaStore((s) => s.updateResearch);
  const say = (s: ResearchSession, l: DraftLine): ResearchSession => ({
    ...s,
    chat: [...s.chat, { id: uid("tl"), speaker: l.speaker, text: l.text, emotion: l.emotion, createdAt: now() }],
  });
  return {
    pause() {
      update(idea.id, session.id, (s) => say(pauseResearch(s), PAUSE_LINE));
      // Up to the table, where they're listening, with the composer ready.
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
      setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message to the Research Triplets"]')?.focus({ preventScroll: true }), 400);
    },
    resume() {
      update(idea.id, session.id, (s) => say(resumeResearch(s), s.pauseReason === "signal_scan" ? SPLIT_UP_LINE : RESUME_LINE));
    },
    retryScan() {
      update(idea.id, session.id, (s) => say(retrySignalScan(s), RETRY_SCAN_LINE));
    },
  };
}

/** At the checkpoint: not happy with the scan (or its search came back empty-handed)? Run it again. */
function RetryScanButton({ idea, session, className = "" }: { idea: Idea; session: ResearchSession; className?: string }) {
  const { retryScan } = usePause(idea, session);
  const scan = session.missions.find((m) => m.step === 0);
  if (session.status !== "researching" || session.pauseReason !== "signal_scan" || scan?.status !== "done") return null;
  return (
    <button onClick={retryScan} className={`btn-ghost !py-1.5 text-sm ${className}`}>
      ↻ Retry the signal scan
    </button>
  );
}

function PauseButton({ idea, session, className = "" }: { idea: Idea; session: ResearchSession; className?: string }) {
  const { pause, resume } = usePause(idea, session);
  if (session.status !== "researching") return null;
  if (session.pauseReason === "signal_scan") {
    return (
      <button onClick={resume} className={`btn-primary !py-1.5 text-sm ${className}`}>
        Go ahead, keep digging →
      </button>
    );
  }
  return session.paused ? (
    <button onClick={resume} className={`btn-primary !py-1.5 text-sm ${className}`}>
      ▶ Resume research
    </button>
  ) : (
    <button onClick={pause} className={`btn-ghost !py-1.5 text-sm ${className}`}>
      ⏸ Pause your research, I have some queries
    </button>
  );
}

export function ResearchExperience({ idea }: { idea: Idea }) {
  const startSession = useIdeaStore((s) => s.startResearchSession);
  const session = idea.research?.[idea.research.length - 1];
  const created = useRef(false);
  useEffect(() => {
    if (session || created.current) return;
    created.current = true;
    startSession(idea.id, createSession(idea));
  }, [session, idea, startSession]);
  // Voice notes and anything else on this page count towards this idea's research (see /admin).
  useEffect(() => {
    setUsageTag({ ideaId: idea.id, ideaTitle: idea.structure.headline, sessionId: session?.id, persona: "researcher" });
  }, [idea.id, idea.structure.headline, session?.id]);
  // A fresh visit starts at their door; coming back drops you straight in.
  const [arrived, setArrived] = useState(() => Boolean(session && (session.meeting.length || session.status !== "meeting")));

  return (
    <main className="relative min-h-dvh">
      <SceneBackdrop src={office.backdropImage!} overlay="bg-gradient-to-b from-warmbg/5 via-warmbg/15 to-warmbg/70" />
      <div className="relative z-10 mx-auto max-w-5xl px-4 pb-10 pt-4 sm:px-8 sm:pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-block rounded-full bg-paper/85 pr-3 shadow-card backdrop-blur">
            <BackLink href={`/idea/${idea.id}`}>Observatory</BackLink>
          </div>
          <div className="flex items-center gap-2">
            <p className="hidden rounded-full bg-paper/80 px-3 py-1 text-xs text-navy/70 shadow-card backdrop-blur lg:block">
              <span aria-hidden>{office.icon}</span> {office.name} · <span className="italic">{office.description}</span>
            </p>
            <MyNotes idea={idea} />
          </div>
        </div>
        <h1 className="sr-only">The Research Triplets: {idea.structure.headline}</h1>
        {session && arrived ? (
          <HighlightToNotes ideaId={idea.id} from="Research team" href={`/idea/${idea.id}/research`}>
            <Room idea={idea} session={session} />
          </HighlightToNotes>
        ) : (
          <div className="mt-6 h-64" />
        )}
      </div>
      {arrived && <ObservatoryPhone idea={idea} variant="pocket" />}
      {!arrived && office.arrival && <ArrivalScene arrival={office.arrival} onEnter={() => setArrived(true)} />}
    </main>
  );
}

/** Saying goodbye to the team: the wrap-up anyone in the room can start. */
const WrapUp = createContext<() => void>(() => {});

function Room({ idea, session }: { idea: Idea; session: ResearchSession }) {
  const [caps, setCaps] = useState<Capabilities | null>(null);
  useEffect(() => {
    void researchCapabilities().then(setCaps);
  }, []);
  const [leaving, setLeaving] = useState(false);
  return (
    <WrapUp.Provider value={() => setLeaving(true)}>
      <OfficeStage idea={idea} session={session} caps={caps} />
      {session.status !== "meeting" && <Workspace idea={idea} session={session} caps={caps} />}
      {leaving && <ResearchFarewell idea={idea} session={session} />}
    </WrapUp.Provider>
  );
}

const farewell = getPersona("researcher")!.environment.farewell!;
const domainExpert = getPersona("domain_expert")!;

/**
 * Leaving the office: the triplets say goodbye (the research ends here if it
 * hadn't), Nex writes up what it changed, you update your idea or not, and then
 * it's on to the domain expert (your SME) — or back to the Observatory.
 */
function ResearchFarewell({ idea, session }: { idea: Idea; session: ResearchSession }) {
  const update = useIdeaStore((s) => s.updateResearch);
  const conclude = useIdeaStore((s) => s.concludeResearch);
  const [result, setResult] = useState<InvestigationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"applied" | "discarded" | null>(null);
  const said = useRef(false);
  // You say bye; they say bye (and whatever hasn't started is left out).
  useEffect(() => {
    if (said.current) return;
    said.current = true;
    const ts = now();
    // Wrapping up early: Naya still pulls together what the team found about the people.
    if (!session.problemBrief && session.findings.some((f) => f.researcherId === "problem"))
      void pullTogether(session)
        .then((brief) => update(idea.id, session.id, (s) => ({ ...s, problemBrief: s.problemBrief ?? brief })))
        .catch(() => undefined);
    update(idea.id, session.id, (s) => ({
      ...wrapUpResearch(s),
      chat: [
        ...s.chat,
        { id: uid("tl"), speaker: "user", text: farewell.userLine, createdAt: ts },
        ...RESEARCH_GOODBYES.map((l, i) => ({ id: uid("tl"), speaker: l.speaker, emotion: l.emotion, text: l.text, createdAt: ts + i + 1 })),
      ],
    }));
  }, [idea.id, session.id, update]);
  const goodbyes = useMemo(
    () => RESEARCH_GOODBYES.map((l, i) => ({ id: `bye-${i}`, role: "persona" as const, speaker: RESEARCHER_BY_ID[l.speaker as ResearcherId].castId, content: l.text, createdAt: 0 })),
    [],
  );
  async function seeWhatChanged() {
    setBusy(true);
    const latest = useIdeaStore.getState().ideas[idea.id];
    const s = latest?.research?.find((r) => r.id === session.id) ?? session;
    const r = await concludeResearch(s, latest ?? idea).catch(() => null);
    setBusy(false);
    if (r) setResult(r);
    else {
      conclude(idea.id, session.id, emptyResult(), false);
      setDone("discarded");
    }
  }
  const next = done ? (
    <div className="mx-auto max-w-md animate-risein rounded-3xl bg-paper/95 p-6 text-left text-ink shadow-lift">
      <p className="label-eyebrow">{done === "applied" ? "Your idea evolved" : "Nothing saved"}</p>
      <h2 className="mt-1 font-display text-2xl font-semibold">Where to next?</h2>
      <p className="mt-1 text-sm text-navy/70">
        {done === "applied"
          ? "Take what the research found to someone who has lived this problem. Dr Iyer, your SME, gets all of it: the findings, their sources, and what's still open."
          : "Nothing from the research was saved to your idea's framing (the findings are still on the board)."}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={`/idea/${idea.id}/talk/${domainExpert.id}`} className="btn-primary">
          {domainExpert.emoji} Talk to {domainExpert.callName ?? domainExpert.name}, your SME →
        </Link>
        <Link href={`/idea/${idea.id}`} className="btn-ghost">
          Back to the Observatory
        </Link>
      </div>
    </div>
  ) : undefined;
  return (
    <>
      <FarewellScene farewell={farewell} goodbyes={goodbyes} busy={busy} onContinue={() => void seeWhatChanged()} after={next} />
      {result && (
        <BeforeAfter
          result={result}
          personaName="the research triplets"
          feedback={{ personaId: "researcher", personaName: "the research team", ideaId: idea.id, ideaTitle: idea.structure.headline, sessionId: session.id }}
          eyebrow="After the research"
          footnote="Everything here comes from the team's findings and their sources, honestly labelled. Nothing is treated as proof; you decide what to believe."
          discardLabel="Not now, don't update"
          onApply={() => {
            conclude(idea.id, session.id, result, true);
            setResult(null);
            setDone("applied");
          }}
          onDiscard={() => {
            conclude(idea.id, session.id, result, false);
            setResult(null);
            setDone("discarded");
          }}
        />
      )}
    </>
  );
}

function emptyResult(): InvestigationResult {
  return { before: "", after: "", changes: [], newEvidence: [], newAssumptions: [], newUnknowns: [], resolvedUnknowns: [], newRisks: [], dimensionUpdates: [], sources: [] };
}

/** "Say bye & see what changed" (or, mid-way, "Wrap up now"). */
function WrapUpButton({ session, tone = "light", className = "" }: { session: ResearchSession; tone?: "light" | "dark"; className?: string }) {
  const leave = useContext(WrapUp);
  const [confirming, setConfirming] = useState(false);
  if (session.status === "meeting" || session.concluded) return null;
  if (session.status === "complete") {
    return (
      <button onClick={leave} className={`btn !py-2 ${tone === "dark" ? "bg-paper text-indigo-deep hover:bg-warmbg" : "btn-primary"} ${className}`}>
        {farewell.button}
      </button>
    );
  }
  const left = session.missions.filter((m) => m.status === "pending").length;
  return confirming ? (
    <span className={`inline-flex flex-wrap items-center gap-2 text-xs ${className}`}>
      <span className="text-navy/70">
        Wrap up now? {left ? `${left} line${left === 1 ? "" : "s"} of inquiry won't be looked into.` : ""}
      </span>
      <button onClick={leave} className="btn-primary !py-1 text-xs">
        Yes, wrap up
      </button>
      <button onClick={() => setConfirming(false)} className="btn-quiet !py-1 text-xs">
        Keep going
      </button>
    </span>
  ) : (
    <button onClick={() => setConfirming(true)} className={`btn-ghost !py-1.5 text-sm ${className}`}>
      👋 Wrap up now & see what changed
    </button>
  );
}

/** A triplet line as the stage speaks it. */
function toStage(l: TeamLine): ChatMessage {
  if (l.speaker === "user") return { id: l.id, role: "user", content: l.text, attachments: l.attachments, createdAt: l.createdAt };
  return { id: l.id, role: "persona", speaker: RESEARCHER_BY_ID[l.speaker].castId, emotion: l.emotion, content: l.text, createdAt: l.createdAt };
}

function OfficeStage({ idea, session, caps }: { idea: Idea; session: ResearchSession; caps: Capabilities | null }) {
  const update = useIdeaStore((s) => s.updateResearch);
  const set = (change: (s: ResearchSession) => ResearchSession) => update(idea.id, session.id, change);
  const lines = useMemo(() => [...session.meeting, ...session.chat], [session.meeting, session.chat]);
  const [shown, setShown] = useState(lines.length);
  const [awaiting, setAwaiting] = useState(false);
  const [input, setInput] = useState("");
  // "Investigate →" from the Structured tab: the question is ready to hand to the team.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q")?.trim();
    if (q) setInput(q.slice(0, 500));
  }, []);
  const asked = useRef(false);
  const inMeeting = session.status === "meeting";
  const briefed = session.meeting.some((l) => l.speaker === "user");
  // The plan they've prepared from everything they know (your answer can change it).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => planResearch(session), [session.id]);

  const add = (field: "meeting" | "chat", drafts: { speaker: TeamLine["speaker"]; text: string; emotion?: string; attachments?: Attachment[] }[]) =>
    set((s) => ({
      ...s,
      [field]: [...s[field], ...drafts.map((d) => ({ id: uid("tl"), speaker: d.speaker, text: d.text, emotion: d.emotion, ...(d.attachments?.length ? { attachments: d.attachments } : {}), createdAt: now() }))],
    }));
  // Documents for the team go with your next message (and onto the idea, for everyone).
  const docs = useDocAttach({ ideaId: idea.id, via: "researcher", perMessage: true, ideaText: `${idea.structure.headline}. ${idea.structure.problem}` });

  // They open the meeting (once), as you sit down.
  useEffect(() => {
    if (session.meeting.length || asked.current) return;
    asked.current = true;
    setAwaiting(true);
    void openMeeting(session, plan)
      .then((l) => add("meeting", l))
      .finally(() => setAwaiting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lines are said one after another, each after the last has landed.
  const pending = lines[shown];
  const beat = useRef({ at: 0, wait: 0 });
  useEffect(() => {
    if (!pending) return;
    if (pending.speaker === "user") {
      setShown((n) => n + 1);
      beat.current = { at: 0, wait: 0 };
      return;
    }
    const delay = Math.max(prefersReducedMotion() ? 0 : FIRST_LINE_PAUSE, beat.current.at + beat.current.wait - Date.now());
    const t = setTimeout(() => {
      beat.current = { at: Date.now(), wait: officeBeat(pending.text) };
      setShown((n) => n + 1);
    }, delay);
    return () => clearTimeout(t);
  }, [pending]);

  const revealing = shown < lines.length;
  // Once they've said their goodbyes and got going, take you down to what they're doing.
  const startedHere = useRef(false);
  useEffect(() => {
    if (!startedHere.current || revealing || session.status !== "researching") return;
    startedHere.current = false;
    const t = setTimeout(
      () => {
        // If the scan already came in while they were saying goodbye, go straight to it.
        const scanIn = useIdeaStore.getState().ideas[idea.id]?.research?.find((r) => r.id === session.id)?.pauseReason === "signal_scan";
        document.getElementById(scanIn ? "signal-scan" : "board")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      },
      prefersReducedMotion() ? 0 : 900,
    );
    return () => clearTimeout(t);
  }, [revealing, session.status]);
  // Coming back while they work (or after they've finished): they look up and say hi.
  const [welcome] = useState(() => (lines.length && session.status !== "meeting" ? { at: lines.length, line: welcomeBack(session) } : null));
  const said = lines.slice(0, shown).map(toStage);
  const visible = welcome && shown >= welcome.at ? [...said.slice(0, welcome.at), welcome.line, ...said.slice(welcome.at)] : said;

  async function brief(text: string) {
    if (awaiting || briefed || docs.reading) return;
    startedHere.current = true;
    const attachments = docs.take();
    const said = text.trim() || (attachments.length ? "I've shared some documents: take them into account." : "Nothing specific. Go ahead.");
    add("meeting", [{ speaker: "user", text: said, attachments }]);
    setShown((n) => Math.max(n, lines.length));
    setInput("");
    setAwaiting(true);
    try {
      const fresh = useIdeaStore.getState().ideas[idea.id];
      const reply = await replyInMeeting(fresh?.research?.find((r) => r.id === session.id) ?? session, withAttachments(said, attachments, fresh?.documents), plan);
      add("meeting", reply.lines);
      // The plan is settled and they start straight away, in the background.
      set((s) => startResearch(s, reply.priorities, reply.skip));
    } finally {
      setAwaiting(false);
    }
  }

  async function ask(text: string) {
    if (awaiting || docs.reading) return;
    const attachments = docs.take();
    const said = text.trim() || (attachments.length ? `I've shared ${attachments.length === 1 ? "a document" : "some documents"}: have a look.` : "");
    if (!said) return;
    // At the signal scan checkpoint, "keep going" is the go-ahead, not a question.
    if (session.pauseReason === "signal_scan" && !prioritiesFrom(said).length) {
      setInput("");
      set((s) => {
        const next = resumeResearch(s);
        const line = (l: DraftLine) => ({ id: uid("tl"), speaker: l.speaker, text: l.text, emotion: l.emotion, createdAt: now() });
        return { ...next, chat: [...s.chat, { id: uid("tl"), speaker: "user", text: said, createdAt: now() }, line(SPLIT_UP_LINE)] };
      });
      setShown((n) => Math.max(n, lines.length));
      return;
    }
    add("chat", [{ speaker: "user", text: said, attachments }]);
    setShown((n) => Math.max(n, lines.length));
    setInput("");
    setAwaiting(true);
    try {
      const fresh = useIdeaStore.getState().ideas[idea.id];
      const latest = fresh?.research?.find((r) => r.id === session.id) ?? session;
      const answer = await askTeam(latest, withAttachments(said, attachments, fresh?.documents));
      set((s) => {
        let next: ResearchSession = {
          ...s,
          chat: [...s.chat, ...answer.lines.map((l) => ({ id: uid("tl"), speaker: l.speaker, text: l.text, emotion: l.emotion, createdAt: now() }))],
        };
        // "Can you check …" becomes work for whoever owns it; she gets on it in the background.
        if (answer.newMission) next = addUserMission(next, answer.newMission.question, answer.newMission.researcherId);
        return next;
      });
    } finally {
      setAwaiting(false);
    }
  }

  const submit = (text: string) => (inMeeting && !briefed ? brief(text) : ask(text));
  const voice = useVoiceInput((t, isFinal, engine) => {
    if (!isFinal) return;
    if (engine === "openai") void submit([input.trim(), t].filter(Boolean).join(" "));
    else setInput((p) => (p ? `${p} ${t}` : t));
  });

  const waitingForBrief = inMeeting && !briefed && session.meeting.length > 0 && !revealing && !awaiting;
  const userTyping = input.trim().length > 0 && !awaiting && !revealing;

  return (
    <section aria-label="With the Research Triplets" className="mt-2">
      <HangoutStage castIds={TRIPLETS} visible={visible} awaiting={awaiting} userTyping={userTyping} place={office.name.toLowerCase()} />

      {revealing && !awaiting && (
        <div className="mt-2 flex justify-center">
          <button onClick={() => setShown(lines.length)} className="rounded-full bg-paper/80 px-3 py-1 text-xs text-navy/70 shadow-card backdrop-blur hover:bg-paper">
            ⏩ Skip ahead
          </button>
        </div>
      )}

      {waitingForBrief && <PlanCard plan={plan} />}

      {/* Always within reach */}
      <div className="sticky bottom-0 z-30 -mx-4 px-4 pb-3 pt-3 sm:-mx-8 sm:px-8">
        <div className="rounded-2xl border border-stone bg-paper/95 p-3 shadow-lift backdrop-blur">
          {!inMeeting && !revealing && <WhileTheyWork idea={idea} session={session} caps={caps} />}
          {waitingForBrief && (
            <p className="px-2 pb-1 text-sm font-medium text-ink">Anything you&apos;d change, add or drop? Or let them get started.</p>
          )}
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit(input);
              }
            }}
            rows={waitingForBrief ? 2 : 1}
            aria-label={inMeeting && !briefed ? "Changes to the research plan" : "Message to the Research Triplets"}
            placeholder={
              inMeeting && !briefed
                ? "e.g. Also check whether restaurant owners would actually pay for this. Skip what's been tried before…"
                : awaiting
                  ? "They're looking through their notes…"
                  : session.pauseReason === "signal_scan"
                    ? "Ask about the scan, or just say “keep going”…"
                    : session.paused
                    ? "The research is paused. Ask them anything…"
                    : "Ask Naya, Aarini & Vera anything, or tell them what to check…"
            }
            disabled={inMeeting && !waitingForBrief && !briefed}
            className="w-full resize-none bg-transparent p-2 text-ink outline-none placeholder:text-navy/40 disabled:opacity-60"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <VoiceButton voice={voice} compact stopLabel="done" disabled={inMeeting && !waitingForBrief && !briefed} />
              <AttachButton onPick={docs.pick} compact disabled={(inMeeting && !waitingForBrief && !briefed) || docs.full || docs.pending.length >= 3} />
              {waitingForBrief ? (
                <button onClick={() => void brief("Looks good. Go ahead.")} className="btn-quiet !py-2 text-sm">
                  👍 Looks good, start
                </button>
              ) : (
                !inMeeting && <span className="hidden text-xs text-navy/50 sm:inline">No need to say who — the right one answers (or @Naya, @Aarini, @Vera).</span>
              )}
            </div>
            <button
              onClick={() => void submit(input)}
              disabled={(!input.trim() && !docs.pending.length) || awaiting || docs.reading || (inMeeting && !waitingForBrief && !briefed)}
              className="btn-primary !py-2"
            >
              {docs.reading ? "Reading…" : inMeeting && !briefed ? "Suggest changes" : "Ask"}
            </button>
          </div>
          {(docs.pending.length > 0 || docs.error) && (
            <div className="space-y-1 px-2 pt-2">
              <DocChips docs={docs.pending} onRemove={docs.remove} />
              {(docs.error || docs.reading) && (
                <p role={docs.error ? "alert" : undefined} className={`text-xs ${docs.error ? "text-coral" : "text-navy/55"}`}>
                  {docs.error ?? `${readingNote(docs.pending)} Sending once they're read.`}
                </p>
              )}
            </div>
          )}
          <VoiceNote voice={voice} />
          {caps && !caps.web && (
            <p className="px-2 pt-2 text-xs text-navy/55">
              🔌 Live web search isn&apos;t switched on, so they can only reason from what you&apos;ve told them — and they&apos;ll say so. Nothing gets made up.
            </p>
          )}
        </div>
      </div>
      <Transcript lines={lines.slice(0, shown)} />
    </section>
  );
}

/** What they say when you walk back in while they're working (or done). Not stored: it's just hello. */
function welcomeBack(session: ResearchSession): ChatMessage {
  const p = progress(session);
  const n = meaningfulFindings(session).length;
  const done = session.status === "complete";
  const speaker = done ? "business" : "problem";
  const r = RESEARCHER_BY_ID[speaker];
  const content = done
    ? `Oh, you're back! We're done: ${plural(n, "meaningful finding")}. The ones that matter most are on the board below.`
    : `Oh, hi! We're still at it, about ${p.pct}% of the way. ${n ? `${plural(n, "finding")} so far, all on the board below.` : "Nothing solid yet, but the board below fills up as we go."}`;
  return { id: `welcome-${session.id}`, role: "persona", speaker: r.castId, emotion: done ? "grin" : "listen", content, createdAt: now() };
}

/** The plan they just laid out, on paper, while you decide whether to change it. */
function PlanCard({ plan }: { plan: ReturnType<typeof planResearch> }) {
  const items = droppablePlan(plan);
  return (
    <section aria-label="Their research plan" className="card mt-3 animate-pop bg-paper/90 p-4 backdrop-blur sm:p-5">
      <p className="label-eyebrow">📋 Their plan</p>
      <ol className="mt-2 space-y-2 text-sm">
        <li className="flex gap-2">
          <span aria-hidden className="w-5 shrink-0 text-center">{SIGNAL_SCAN.emoji}</span>
          <span>
            <span className="font-semibold text-ink">All three, together:</span> <span className="text-navy/75">{SIGNAL_SCAN.title}. {SIGNAL_SCAN.mission}</span>
          </span>
        </li>
        {RESEARCH_TEAM.map((r) => {
          const mine = items.filter((m) => m.researcherIds[0] === r.id);
          if (!mine.length) return null;
          const t = researcherColor(r.id);
          return (
            <li key={r.id} className="flex gap-2">
              <ResearcherAvatar id={r.id} size={20} className="mt-0.5" />
              <span>
                <span className="font-semibold" style={{ color: t.ink }}>
                  {r.name}:
                </span>{" "}
                <span className="text-navy/75">{mine.map(planLabel).join(" · ")}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** A plan item's short name (an assumption test names the assumption). */
function planLabel(m: ReturnType<typeof planResearch>[number]): string {
  if (m.title === "Test an assumption") {
    const a = m.question.match(/"(.+)"/)?.[1];
    return a ? `Test: “${short(a, 48)}”` : m.title;
  }
  return m.title.replace(/[?.]$/, "");
}

/** Once they've started: it runs in the background, so you're free to go (always in view, on the composer). */
function WhileTheyWork({ idea, session, caps }: { idea: Idea; session: ResearchSession; caps: Capabilities | null }) {
  const p = progress(session);
  const eta = useEta(session, caps);
  if (session.status === "complete") {
    return (
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-moss-soft/80 px-3 py-2 text-sm">
        <span className="font-medium text-ink">✅ {p.milestone}</span>
        <span className="flex flex-wrap items-center gap-3">
          <a href="#top" className="font-medium text-indigo underline-offset-2 hover:underline">
            See the top findings ↓
          </a>
          <WrapUpButton session={session} className="!py-1 text-sm" />
          {session.concluded && (
            <Link href={`/idea/${idea.id}/talk/${domainExpert.id}`} className="font-medium text-indigo underline-offset-2 hover:underline">
              {domainExpert.emoji} Talk to {domainExpert.callName ?? domainExpert.name}, your SME →
            </Link>
          )}
        </span>
      </div>
    );
  }
  if (session.pauseReason === "signal_scan") {
    return (
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-soft/80 px-3 py-2 text-sm">
        <span className="text-ink">
          <span aria-hidden>{SIGNAL_SCAN.emoji} </span>
          <span className="font-medium">The signal scan is in.</span>{" "}
          <span className="text-navy/65">Have a read; they&apos;ll wait for you.</span>{" "}
          <a href="#signal-scan" className="whitespace-nowrap text-xs font-medium text-indigo underline-offset-2 hover:underline">
            Read it ↓
          </a>
        </span>
        <span className="flex flex-wrap gap-2">
          <RetryScanButton idea={idea} session={session} />
          <PauseButton idea={idea} session={session} />
        </span>
      </div>
    );
  }
  if (session.paused) {
    return (
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-soft/80 px-3 py-2 text-sm">
        <span className="text-ink">
          <span aria-hidden>⏸ </span>
          <span className="font-medium">Research paused</span> <span className="text-navy/65">· ask them anything, then pick it back up</span>
        </span>
        <span className="flex flex-wrap gap-2">
          <WrapUpButton session={session} />
          <PauseButton idea={idea} session={session} />
        </span>
      </div>
    );
  }
  return (
    <div className="mb-2 rounded-xl bg-warmbg/80 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <p className="text-ink">
          <span aria-hidden className="mr-1 inline-block animate-pulse">🔎</span>
          <span className="font-medium">Researching in the background</span> <span className="text-navy/60">· {p.pct}% · ⏱ {eta}</span>
        </p>
        <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium">
          <a href="#board" className="text-navy/70 underline-offset-2 hover:underline">
            Watch the board ↓
          </a>
          <Link href={`/idea/${idea.id}`} className="text-indigo underline-offset-2 hover:underline">
            Back to the Observatory →
          </Link>
        </span>
      </div>
      <p className="text-xs text-navy/60">No need to wait here. Go anywhere in the app; they&apos;ll text you when something turns up.</p>
      <WrapUpButton session={session} className="mt-1.5" />
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-stone/60" aria-hidden>
        <div className="h-full rounded-full bg-gradient-to-r from-coral via-indigo to-teal transition-[width] duration-700" style={{ width: `${Math.max(p.pct, 4)}%` }} />
      </div>
    </div>
  );
}

/** When web research is on but searches aren't bringing back anything citable: say so, and why. */
function SearchTrouble({ session }: { session: ResearchSession }) {
  const searched = session.missions.filter((m) => m.status === "done");
  const troubled = searched.filter((m) => m.searchIssue);
  if (!troubled.length) return null;
  const latest = troubled[troubled.length - 1].searchIssue!;
  const allFailed = troubled.length === searched.length;
  return (
    <p className="mt-3 rounded-xl bg-coral-soft/70 px-3 py-2 text-xs text-[#8A3B2E]">
      ⚠️ {allFailed ? "The web search hasn't brought back anything citable yet" : `${troubled.length} of ${searched.length} lines of inquiry came back without citable sources`}: {latest}. Those findings
      only use what you&apos;ve told them, and say so.{" "}
      <a href="/api/research/check?run=1" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">
        Check the web search setup →
      </a>
    </p>
  );
}

/** Everything said so far — the stage only shows the moment. */
function Transcript({ lines }: { lines: TeamLine[] }) {
  if (!lines.length) return null;
  return (
    <details className="group rounded-2xl border border-white/50 bg-paper/80 shadow-card backdrop-blur">
      <summary className="cursor-pointer list-none rounded-2xl px-4 py-3 text-sm font-medium text-navy/75 hover:bg-paper">
        <span aria-hidden>📜</span> Conversation so far ({lines.length}){" "}
        <span aria-hidden className="inline-block transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="scroll-slim max-h-[50dvh] space-y-3 overflow-y-auto border-t border-stone/60 p-4">
        {lines.map((l) => (
          <MeetingLine key={l.id} line={l} />
        ))}
      </div>
    </details>
  );
}

function MeetingLine({ line }: { line: TeamLine }) {
  if (line.speaker === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo px-4 py-2.5 text-paper">
          {line.text}
          <AttachmentChips attachments={line.attachments} dark />
        </div>
      </div>
    );
  }
  const r = RESEARCHER_BY_ID[line.speaker];
  const t = researcherColor(r.id);
  return (
    <div className="flex items-end gap-2.5">
      <BuddyFace speaker={r.castId} emotion={line.emotion} size={40} />
      <div className="max-w-[88%]">
        <p className="mb-0.5 text-xs font-semibold" style={{ color: t.ink }}>
          {r.name} <span className="font-normal text-navy/50">· {r.title}</span>
        </p>
        <div className="rounded-2xl rounded-bl-md border bg-paper px-4 py-2.5 text-ink shadow-card" style={{ borderColor: `${t.base}40` }}>
          <Inline text={line.text} />
        </div>
      </div>
    </div>
  );
}

// ---- The board --------------------------------------------------------------------

function Workspace({ idea, session, caps }: { idea: Idea; session: ResearchSession; caps: Capabilities | null }) {
  const update = useIdeaStore((s) => s.updateResearch);
  const set = (change: (s: ResearchSession) => ResearchSession) => update(idea.id, session.id, change);
  const params = useSearchParams();
  const focusId = params.get("f") ?? undefined;
  const [full, setFull] = useState(false);
  const [tab, setTab] = useState<InvestigationTab>(RESEARCH_TEAM[0].id);
  const top = useMemo(() => (session.topAnnounced || session.status === "complete" ? topFindings(session) : []), [session]);
  const p = progress(session);
  const complete = session.status === "complete";
  /** Open the full investigation (on a tab) and take you to it. */
  const showFindings = (on?: InvestigationTab) => {
    if (on) setTab(on);
    setFull(true);
    setTimeout(() => document.getElementById("investigation")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }), 80);
  };

  // A notification opens straight into its discovery (on its researcher's tab).
  useEffect(() => {
    if (!focusId) return;
    const f = session.findings.find((x) => x.id === focusId);
    if (f && !top.some((x) => x.id === focusId)) {
      setTab(f.researcherId);
      setFull(true);
    }
    const t = setTimeout(() => document.getElementById(`finding-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);
  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    if (!hash) return;
    const t = setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    return () => clearTimeout(t);
  }, []);

  const scanFindings = session.findings.filter((f) => session.missions.find((m) => m.id === f.missionId)?.step === 0);
  const scanMission = session.missions.find((m) => m.step === 0);
  const noWeb = caps ? !caps.web : !session.webResearch;
  const eta = useEta(session, caps);
  const checkpoint = session.pauseReason === "signal_scan";
  // The scan just came in while you're here: take you to it.
  const wasCheckpoint = useRef(checkpoint);
  useEffect(() => {
    const arrived = checkpoint && !wasCheckpoint.current;
    wasCheckpoint.current = checkpoint;
    if (!arrived) return;
    const t = setTimeout(
      () => document.getElementById("signal-scan")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }),
      prefersReducedMotion() ? 0 : 600,
    );
    return () => clearTimeout(t);
  }, [checkpoint]);

  return (
    <div id="board" className="mt-5 scroll-mt-4 space-y-6">
      {/* Where they are: real progress, meaningful milestones */}
      <section aria-label="Research progress" className="card bg-paper/90 p-4 backdrop-blur sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              {RESEARCH_TEAM.map((r) => (
                <ResearcherAvatar
                  key={r.id}
                  id={r.id}
                  size={40}
                  working={!complete && session.missions.some((m) => m.status === "running" && m.researcherIds.includes(r.id))}
                />
              ))}
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/55">
                {complete ? "Investigation complete" : session.pauseReason === "signal_scan" ? "Waiting for you" : session.paused ? "Paused" : "Investigating"}
              </p>
              <p aria-live="polite" className="font-medium text-ink">
                {p.milestone}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {eta && !session.paused && <span className="chip bg-indigo-soft text-indigo-deep">⏱ {eta}</span>}
            <span className="chip bg-warmbg text-navy/70">
              {p.missionsDone} of {p.missionsTotal} lines of inquiry · {plural(meaningfulFindings(session).length, "finding")}
            </span>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone/60" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Investigation progress">
          <div className="h-full rounded-full bg-gradient-to-r from-coral via-indigo to-teal transition-[width] duration-700" style={{ width: `${Math.max(p.pct, 4)}%` }} />
        </div>
        {!complete && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PauseButton idea={idea} session={session} />
            <RetryScanButton idea={idea} session={session} />
            {session.pauseReason === "user" && <span className="text-xs text-navy/60">Ask them anything up top; nothing new starts until you resume.</span>}
            {session.pauseReason === "signal_scan" && (
              <a href="#signal-scan" className="text-xs font-medium text-indigo underline-offset-2 hover:underline">
                Read the signal scan first ↓
              </a>
            )}
          </div>
        )}
        {!noWeb && <SearchTrouble session={session} />}
        {noWeb && (
          <p className="mt-3 rounded-xl bg-amber-soft/70 px-3 py-2 text-xs text-[#7A5418]">
            🔌 Live web research isn&apos;t switched on, so the team is working only from what you&apos;ve told them. Nothing here comes from the outside world unless it shows a source; what they can&apos;t check stays an open question.
          </p>
        )}
      </section>

      {/* The conclusion first, once they're done */}
      {complete && session.synthesis && (
        <Summary
          idea={idea}
          session={session}
          onFindings={() => showFindings()}
          onTalk={() => (document.querySelector('[aria-label="Message to the Research Triplets"]') as HTMLTextAreaElement | null)?.focus()}
        />
      )}

      {/* Step 0: the signal scan, together */}
      <section
        id="signal-scan"
        aria-label="Signal scan"
        className={`card scroll-mt-4 overflow-hidden bg-paper/90 backdrop-blur ${checkpoint ? "ring-2 ring-indigo/60 ring-offset-2 ring-offset-transparent" : ""}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone/60 bg-gradient-to-r from-coral-soft/60 via-indigo-soft/50 to-teal-soft/60 px-5 py-3">
          <p className="font-display text-lg font-semibold text-ink">
            {SIGNAL_SCAN.emoji} {SIGNAL_SCAN.title} <span className="text-sm font-normal text-navy/60">· all three, together</span>
          </p>
          <p className="text-sm italic text-navy/70">&ldquo;{SIGNAL_SCAN.mission}&rdquo;</p>
        </div>
        <ol className="grid items-start gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {SIGNAL_SCAN.questions.map((q, i) => (
            <ScanItem key={q.key} q={q} n={i + 1} session={session} findings={scanFindings} running={scanMission?.status === "running" || scanMission?.status === "pending"} settled={Boolean(scanMission) && scanMission?.status === "done"} />
          ))}
        </ol>
        {checkpoint && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone/60 bg-indigo-soft/50 px-5 py-3">
            <p className="text-sm text-ink">
              <span className="font-medium">Take your time.</span>{" "}
              <span className="text-navy/70">Ask them about any of it up top. When you&apos;re ready, they split up and dig in.</span>
            </p>
            <span className="flex flex-wrap gap-2">
              <RetryScanButton idea={idea} session={session} />
              <PauseButton idea={idea} session={session} />
            </span>
          </div>
        )}
      </section>

      {/* The top 6, straight after the scan */}
      <section id="top" aria-label="Top findings" className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div className="rounded-2xl bg-paper/80 px-4 py-2 shadow-card backdrop-blur">
            <p className="label-eyebrow">🗂️ Top findings</p>
            <h2 className="font-display text-2xl font-semibold text-ink">{top.length ? "The six things that matter most so far" : "Coming together…"}</h2>
          </div>
          <button onClick={() => (full ? setFull(false) : showFindings())} aria-expanded={full} className="btn-ghost !py-1.5 text-sm">
            {full ? "Hide the full investigation" : `🔍 Explore the full investigation (${session.findings.length})`}
          </button>
        </div>
        {top.length ? (
          <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
            {top.map((f, i) => (
              <FindingCard key={f.id} f={f} session={session} rank={i + 1} highlight={f.id === focusId} collapsible />
            ))}
          </div>
        ) : (
          <p className="card bg-paper/85 p-5 text-sm text-navy/65 backdrop-blur">
            The top findings appear once the team has enough to say — {meaningfulFindings(session).length} of 6 so far. You don&apos;t need to wait here: they&apos;ll text you.
          </p>
        )}
        {top.length > 0 && <p className="mt-2 text-xs text-navy/55">Ranked by how much they change what you know, not by who found them. Click one to open it.</p>}
      </section>

      {full && <FullInvestigation session={session} focusId={focusId} tab={tab} onTab={setTab} onClose={() => setFull(false)} />}

      {session.problemBrief && <ProblemBriefCard brief={session.problemBrief} session={session} />}

      {/* Each researcher's desk, side by side, each scrolling on its own */}
      <section aria-label="What each researcher is finding" className="grid gap-4 lg:grid-cols-3">
        {RESEARCH_TEAM.map((r) => (
          <Desk key={r.id} id={r.id} session={session} focusId={focusId} onOpen={() => showFindings(r.id)} />
        ))}
      </section>

      {/* At the bottom, closed until you open them: your call on the rabbit holes, and the team talking it through */}
      {session.rabbitHoles.length > 0 && <RabbitHoles session={session} set={set} />}
      {session.moments.length > 0 && (
        <Fold id="at-the-board" title="🧵 At the board" hint="The team connecting each other's findings">
          <div className="scroll-slim max-h-[26rem] space-y-4 overflow-y-auto px-5 pb-4">
            {session.moments.slice(-3).map((mo) => (
              <div key={mo.id} className="space-y-2">
                {mo.lines.map((l, i) => (
                  <MeetingLine key={i} line={{ id: `${mo.id}-${i}`, speaker: l.researcherId, text: l.text, emotion: l.emotion, createdAt: mo.createdAt }} />
                ))}
              </div>
            ))}
          </div>
        </Fold>
      )}
    </div>
  );
}

/** A section that stays closed until you open it (or arrive at it by its link). */
function Fold({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => {
      if (window.location.hash === `#${id}`) setOpen(true);
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, [id]);
  return (
    <details id={id} open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="card group scroll-mt-20 bg-paper/90 backdrop-blur">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <span className="label-eyebrow">{title}</span>
        <span className="flex items-center gap-2 text-xs text-navy/55">
          {hint}
          <span aria-hidden className="transition-transform group-open:rotate-180">⌄</span>
        </span>
      </summary>
      {children}
    </details>
  );
}

const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);

/** "reddit.com/r/procurement", "linkedin.com": where a source lives, in a few characters. */
function sourceLabel(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const [a, b] = u.pathname.split("/").filter(Boolean);
    return host.endsWith("reddit.com") && a === "r" && b ? `${host}/r/${b}` : host;
  } catch {
    return url;
  }
}

/** The rabbit holes, as a compact set of tiles: open ones first, decided ones quieter. */
function RabbitHoles({ session, set }: { session: ResearchSession; set: (change: (s: ResearchSession) => ResearchSession) => void }) {
  const rank = (st: string) => (st === "open" ? 0 : st === "later" ? 1 : st === "investigating" ? 2 : 3);
  const holes = [...session.rabbitHoles].sort((a, b) => rank(a.status) - rank(b.status));
  const open = holes.filter((h) => h.status === "open" || h.status === "later").length;
  return (
    <Fold id="rabbit-holes" title="🕳️ Rabbit holes · your call" hint={open ? `${open} waiting on you` : "All decided"}>
      <div className="scroll-slim grid max-h-[26rem] gap-2 overflow-y-auto px-4 pb-4 sm:grid-cols-2 lg:grid-cols-3">
        {holes.map((rh) => {
          const t = researcherColor(rh.researcherId);
          const decided = rh.status === "investigating" || rh.status === "done";
          return (
            <div
              key={rh.id}
              className={`flex flex-col rounded-xl border-2 border-dashed p-3 ${decided ? "bg-warmbg/40 opacity-75" : "bg-paper"}`}
              style={{ borderColor: `${t.base}55` }}
            >
              <p className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: t.ink }}>
                <ResearcherAvatar id={rh.researcherId} size={18} />
                {RESEARCHER_BY_ID[rh.researcherId].name}
                {rh.recommended && rh.status === "open" && <span className="font-medium text-indigo">· worth it, they think</span>}
              </p>
              <p className="mt-1 line-clamp-2 font-display text-[15px] font-semibold leading-snug text-ink" title={rh.title}>
                {rh.title}
              </p>
              <p className="mt-1 line-clamp-3 flex-1 text-xs leading-relaxed text-navy/65" title={rh.why}>
                {rh.why}
              </p>
              {rh.status === "open" || rh.status === "later" ? (
                <div className="mt-2 flex gap-1.5">
                  <button onClick={() => set((s) => investigateRabbitHole(s, rh.id))} className="btn-primary !px-3 !py-1 text-xs">
                    Investigate
                  </button>
                  {rh.status === "open" ? (
                    <button onClick={() => set((s) => postponeRabbitHole(s, rh.id))} className="btn-ghost !px-3 !py-1 text-xs">
                      Later
                    </button>
                  ) : (
                    <span className="self-center text-[11px] text-navy/50">set aside for later</span>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-[11px] font-medium text-navy/60">{rh.status === "investigating" ? "🔎 Investigating now…" : "✓ Investigated — see the findings"}</p>
              )}
            </div>
          );
        })}
      </div>
    </Fold>
  );
}

function Desk({ id, session, focusId, onOpen }: { id: ResearcherId; session: ResearchSession; focusId?: string; onOpen: () => void }) {
  const r = RESEARCHER_BY_ID[id];
  const t = researcherColor(id);
  const status = domainStatus(session, id);
  const mine = session.findings.filter((f) => f.researcherId === id).reverse();
  const leftOut = session.missions.filter((m) => m.researcherIds[0] === id && m.skippedBecause === "You asked us to leave this out.");
  return (
    <div className="card flex flex-col overflow-hidden bg-paper/90 backdrop-blur">
      <div className="flex items-center gap-3 border-b px-4 py-3" style={{ backgroundColor: `${t.soft}`, borderColor: `${t.base}33` }}>
        <ResearcherAvatar id={id} size={44} working={status.active} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight" style={{ color: t.ink }}>
            {r.name} <span className="text-xs font-normal text-navy/60">· {r.title}</span>
          </p>
          <p aria-live="polite" className="truncate text-sm text-ink/80">
            {status.headline}
          </p>
        </div>
        {mine.length > 0 && <span className="chip shrink-0 bg-paper/80 text-navy/70">{mine.length}</span>}
      </div>
      <div className="scroll-slim max-h-[24rem] flex-1 space-y-2 overflow-y-auto p-3">
        {status.lines[0] && mine.length > 1 && <p className="px-1 text-xs font-medium text-navy/60">{status.lines[0]}</p>}
        {mine.length ? (
          mine.map((f) => <FindingCard key={f.id} f={f} session={session} compact highlight={f.id === focusId} />)
        ) : (
          <p className="px-1 py-4 text-center text-sm italic text-navy/45">Nothing pinned yet.</p>
        )}
        {leftOut.length > 0 && (
          <p className="px-1 text-xs text-navy/50">
            <span aria-hidden>✂️ </span>Left out, as you asked: {leftOut.map(planLabel).join(", ")}
          </p>
        )}
      </div>
      {mine.length > 0 && (
        <button onClick={onOpen} className="border-t border-stone/60 px-4 py-2 text-left text-xs font-medium text-indigo hover:bg-warmbg/60">
          Sources &amp; detail for {r.name}&apos;s findings →
        </button>
      )}
    </div>
  );
}

type InvestigationTab = ResearcherId | "open" | "sources" | "trail" | "discarded";

/** Everything they found, one tab at a time, in a box that scrolls on its own. */
function FullInvestigation({
  session,
  focusId,
  tab,
  onTab,
  onClose,
}: {
  session: ResearchSession;
  focusId?: string;
  tab: InvestigationTab;
  onTab: (t: InvestigationTab) => void;
  onClose: () => void;
}) {
  const unknowns = session.findings.filter((f) => f.kind === "unknown");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // A finding you were sent to keeps its place; otherwise a new tab starts at the top.
    if (!focusId) box.current?.scrollTo({ top: 0 });
  }, [tab, focusId]);
  const tabs: { id: InvestigationTab; label: string; n?: number }[] = [
    ...RESEARCH_TEAM.map((r) => ({ id: r.id as InvestigationTab, label: r.name, n: session.findings.filter((f) => f.researcherId === r.id).length })),
    { id: "open", label: "Conflicts & unknowns", n: session.contradictions.length + unknowns.length },
    { id: "sources", label: "Sources", n: session.sources.length },
    { id: "trail", label: "Research trail", n: session.missions.length },
    ...(session.discarded.length ? [{ id: "discarded" as InvestigationTab, label: "Discarded", n: session.discarded.length }] : []),
  ];
  const researcher = RESEARCH_TEAM.find((r) => r.id === tab);
  const mine = researcher ? session.findings.filter((f) => f.researcherId === researcher.id) : [];
  return (
    <section id="investigation" aria-label="The full investigation" className="card scroll-mt-4 bg-paper/95 backdrop-blur">
      <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5 sm:px-6">
        <div>
          <p className="label-eyebrow">🔍 The full investigation</p>
          <p className="text-sm text-navy/65">Everything the team found, where it came from, and what they set aside.</p>
        </div>
        <button onClick={onClose} className="btn-quiet !py-1 text-xs">
          Close ✕
        </button>
      </div>
      <div role="tablist" aria-label="Parts of the investigation" className="scroll-slim mt-3 flex gap-1 overflow-x-auto border-b border-stone/60 px-4 sm:px-5">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => onTab(t.id)}
            className={`-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              tab === t.id ? "border-ink text-ink" : "border-transparent text-navy/55 hover:text-ink"
            }`}
          >
            {RESEARCH_TEAM.some((r) => r.id === t.id) && <ResearcherAvatar id={t.id as ResearcherId} size={20} />}
            {t.label}
            {typeof t.n === "number" && <span className="text-xs font-normal text-navy/45">{t.n}</span>}
          </button>
        ))}
      </div>
      <div ref={box} role="tabpanel" className="scroll-slim max-h-[65dvh] overflow-y-auto p-4 sm:p-5">
        {researcher &&
          (mine.length ? (
            <>
              <p className="mb-2 text-sm text-navy/60">
                {researcher.name} · {researcher.title} <span className="text-navy/45">· click a finding to open it</span>
              </p>
              <div className="grid items-start gap-2 md:grid-cols-2">
                {mine.map((f) => (
                  <FindingCard key={f.id} f={f} session={session} highlight={f.id === focusId} collapsible />
                ))}
              </div>
            </>
          ) : (
            <p className="py-6 text-center text-sm italic text-navy/50">Nothing from {researcher.name} yet.</p>
          ))}
        {tab === "open" && <ConflictsAndUnknowns session={session} unknowns={unknowns} />}
        {tab === "sources" && (
          <Block title={`🔗 Sources (${session.sources.length})`}>
            {session.sources.length ? (
              session.sources.map((s) => (
                <li key={s.id} className="truncate">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer noopener" className="text-teal hover:underline">
                      {s.title}
                    </a>
                  ) : (
                    s.title
                  )}
                </li>
              ))
            ) : (
              <li className="italic text-navy/55">No external sources yet{session.webResearch ? "." : " — live web research is off."}</li>
            )}
          </Block>
        )}
        {tab === "trail" && (
          <Block title="🧭 Research trail">
            {session.missions.map((m) => (
              <li key={m.id} className="flex flex-wrap items-baseline gap-x-2">
                <span aria-hidden>{m.status === "done" ? "✓" : m.status === "running" ? "…" : m.status === "skipped" ? "⤼" : "○"}</span>
                <span className="font-medium text-ink">{m.title}</span>
                <span className="text-navy/55">
                  — {m.researcherIds.map((id) => RESEARCHER_BY_ID[id].name).join(", ")} · {m.why}
                  {m.skippedBecause ? ` (${m.skippedBecause})` : ""}
                </span>
                {m.queries?.length ? <span className="w-full pl-5 text-xs text-navy/45">Searched: {m.queries.join(" · ")}</span> : null}
              </li>
            ))}
          </Block>
        )}
        {tab === "discarded" && (
          <Block title="🗑️ Discarded leads">
            {session.discarded.map((d, i) => (
              <li key={i}>
                <span className="text-navy/80">{d.statement}</span> <span className="text-xs text-navy/50">— {RESEARCHER_BY_ID[d.researcherId].name}: {d.reason}</span>
              </li>
            ))}
          </Block>
        )}
      </div>
    </section>
  );
}

/** One signal-scan question: its headline until clicked, then the quote and the source. */
function ScanItem({
  q,
  n,
  session,
  findings,
  running,
  settled,
}: {
  q: (typeof SIGNAL_SCAN.questions)[number];
  n: number;
  session: ResearchSession;
  findings: ResearchFinding[];
  running: boolean;
  settled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const on = findings.filter((f) => f.signal === q.key);
  const hit = bestScanFinding(findings, q.key);
  const solid = Boolean(hit && hit.kind !== "gap");
  const src = hit?.sourceIds.map((id) => session.sources.find((x) => x.id === id)).find((x) => x?.url);
  const more = solid;
  return (
    <li className={`rounded-xl border ${solid ? "border-moss/40 bg-moss-soft/40" : "border-stone/70 bg-warmbg/50"}`}>
      <button type="button" onClick={() => more && setOpen((o) => !o)} aria-expanded={more ? open : undefined} className={`block w-full p-3 text-left ${more ? "cursor-pointer" : "cursor-default"}`}>
        <span className="flex items-start justify-between gap-2 text-xs font-semibold text-navy/70">
          <span>
            <span aria-hidden>{solid ? "✓" : running ? "…" : "○"}</span> {n}. {q.label}
          </span>
          {more && (
            <span aria-hidden className="text-navy/40">
              {open ? "⌃" : "⌄"}
            </span>
          )}
        </span>
        {solid && hit ? (
          <span className={`mt-1 text-sm text-ink/80 ${open ? "block" : "line-clamp-2"}`}>
            <Inline text={hit.statement} />
          </span>
        ) : (
          <span className="mt-1 block text-sm italic text-navy/45">{running || !settled ? q.question : "Still digging: nothing citable on this one yet."}</span>
        )}
      </button>
      {open && solid && hit && (
        <div className="px-3 pb-3">
          {hit.quote && <blockquote className="border-l-2 border-moss/50 pl-2 text-xs italic text-navy/70">&ldquo;{hit.quote}&rdquo;</blockquote>}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-navy/55">
            {src?.url && (
              <a href={src.url} target="_blank" rel="noreferrer" className="font-medium text-indigo underline-offset-2 hover:underline">
                {sourceLabel(src.url)} ↗
              </a>
            )}
            {hit.sourceTier && TIER_BADGE[hit.sourceTier] && <span>{TIER_BADGE[hit.sourceTier]}</span>}
            {on.length > 1 && <span>+{on.length - 1} more below</span>}
          </p>
        </div>
      )}
    </li>
  );
}

/** A line of text you can click open: short until you want the rest. */
function Clamp({ text, lines = 2 }: { text: string; lines?: 2 | 3 }) {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} title={open ? undefined : "Click to read it all"} className="block w-full text-left">
      <span className={`text-sm leading-snug text-ink/85 ${open ? "block" : lines === 3 ? "line-clamp-3" : "line-clamp-2"}`}>
        <Inline text={text} />
      </span>
    </button>
  );
}

/** One side of a conflict: who found it and what they found. */
function Side({ f, stance }: { f?: ResearchFinding; stance: "for" | "against" }) {
  if (!f) return <div />;
  const t = researcherColor(f.researcherId);
  return (
    <div className={`rounded-xl border p-3 ${stance === "for" ? "border-moss/30 bg-moss-soft/30" : "border-coral/30 bg-coral-soft/30"}`}>
      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold">
        <span className={stance === "for" ? "text-moss" : "text-coral"}>{stance === "for" ? "▲ For the idea" : "▼ Against it"}</span>
        <span className="text-navy/40">·</span>
        <ResearcherAvatar id={f.researcherId} size={16} />
        <span style={{ color: t.ink }}>{RESEARCHER_BY_ID[f.researcherId].name}</span>
      </p>
      <Clamp text={f.statement} lines={3} />
    </div>
  );
}

/** Conflicts, grouped by the part of the idea they're about; unknowns, by who flagged them. Short until clicked. */
function ConflictsAndUnknowns({ session, unknowns }: { session: ResearchSession; unknowns: ResearchFinding[] }) {
  const byId = (id: string) => session.findings.find((f) => f.id === id);
  const label = (d?: string) => DIMENSIONS.find((x) => x.key === d)?.label ?? "Other";
  const groups = new Map<string, ResearchContradiction[]>();
  for (const c of session.contradictions) {
    const d = label(byId(c.findingIds[0])?.dimension);
    groups.set(d, [...(groups.get(d) ?? []), c]);
  }
  return (
    <div className="space-y-6">
      <section aria-label="Where the evidence conflicts">
        <p className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
          ⚖️ Where the evidence conflicts <span className="text-xs font-normal text-navy/50">{session.contradictions.length} · click any side to read it all</span>
        </p>
        {groups.size ? (
          <div className="space-y-4">
            {[...groups].map(([dim, cs]) => (
              <div key={dim}>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-navy/55">{dim}</p>
                <ul className="space-y-2">
                  {cs.map((c) => {
                    const [a, b] = c.findingIds.map(byId);
                    const pro = [a, b].find((f) => f?.polarity === "supporting") ?? a;
                    const con = [a, b].find((f) => f && f !== pro) ?? b;
                    return (
                      <li key={c.id} className="grid gap-2 sm:grid-cols-2">
                        <Side f={pro} stance="for" />
                        <Side f={con} stance="against" />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm italic text-navy/55">No conflicts so far.</p>
        )}
      </section>
      <section aria-label="Still unknown">
        <p className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
          ❓ Still unknown <span className="text-xs font-normal text-navy/50">{unknowns.length} · by who flagged it</span>
        </p>
        {unknowns.length ? (
          <div className="grid items-start gap-3 md:grid-cols-3">
            {RESEARCH_TEAM.map((r) => {
              const mine = unknowns.filter((f) => f.researcherId === r.id);
              if (!mine.length) return null;
              const t = researcherColor(r.id);
              return (
                <div key={r.id} className="rounded-xl border bg-paper/70 p-3" style={{ borderColor: `${t.base}40` }}>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: t.ink }}>
                    <ResearcherAvatar id={r.id} size={18} /> {r.name} <span className="font-normal text-navy/45">· {mine.length}</span>
                  </p>
                  <ul className="space-y-2">
                    {mine.map((f) => (
                      <li key={f.id} className="border-t border-stone/50 pt-2 first:border-0 first:pt-0">
                        <Clamp text={f.statement} />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm italic text-navy/55">Nothing flagged as unknown.</p>
        )}
      </section>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-ink">{title}</p>
      <ul className="space-y-1 text-sm text-ink/80">{children}</ul>
    </div>
  );
}

function Summary({
  idea,
  session,
  onFindings,
  onTalk,
}: {
  idea: Idea;
  session: ResearchSession;
  onFindings: () => void;
  onTalk: () => void;
}) {
  const syn = session.synthesis!;
  return (
    <section id="summary" aria-label="What the investigation found" className="scroll-mt-20 overflow-hidden rounded-3xl bg-gradient-to-br from-indigo via-indigo-deep to-[#2E2785] p-6 text-paper shadow-lift">
      <p className="text-[11px] font-bold uppercase tracking-wider text-paper/70">Investigation complete</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-semibold">
          {meaningfulFindings(session).length} meaningful findings{session.webResearch ? ` from ${session.sources.length} sources` : ""}.
        </h2>
        <button onClick={onFindings} className="btn !py-1.5 bg-paper text-sm font-semibold text-indigo-deep hover:bg-warmbg">
          🗂️ Open findings
        </button>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <SummaryList title="What changed" items={syn.whatChanged} empty="Nothing moved much yet." />
        <SummaryList title="What contradicts the idea" items={syn.contradictsIdea} empty="Nothing contradicts it yet — that isn't the same as support." />
        <SummaryList title="What we still don't know" items={syn.stillUnknown} empty="—" />
      </div>
      {syn.biggestUnknown && (
        <p className="mt-4 rounded-2xl bg-white/10 px-4 py-3 text-sm">
          <span className="font-semibold">Biggest unknown:</span> {syn.biggestUnknown}
        </p>
      )}
      <p className="mt-3 text-sm text-paper/85">
        <span className="font-semibold">Next best investigation:</span> {syn.nextBest.label}. {syn.nextBest.reason}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <WrapUpButton session={session} tone="dark" />
        <Link href={`/idea/${idea.id}/talk/${domainExpert.id}`} className="btn !py-2 bg-paper/25 font-semibold text-paper ring-1 ring-paper/60 hover:bg-paper/35">
          {domainExpert.emoji} Talk to {domainExpert.callName ?? domainExpert.name}, your SME
        </Link>
        <button onClick={onTalk} className="btn !py-2 border border-white/30 text-paper hover:bg-white/10">
          💬 Talk to the team
        </button>
      </div>
    </section>
  );
}

function SummaryList({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="rounded-2xl bg-white/10 p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-paper/70">{title}</p>
      <ul className="mt-2 space-y-1.5 text-sm text-paper/90">
        {items.length ? items.slice(0, 4).map((x, i) => <li key={i}>• {short(x, 160)}</li>) : <li className="italic text-paper/60">{empty}</li>}
      </ul>
    </div>
  );
}

