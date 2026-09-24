"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BackLink } from "@/components/atoms";
import { Inline, prefersReducedMotion } from "@/components/ChatBits";
import { SpokenText } from "@/components/HangoutStage";
import { SceneBackdrop } from "@/components/SceneBackdrop";
import { ObservatoryPhone } from "@/components/ObservatoryPhone";
import { VoiceButton, VoiceNote } from "@/components/VoiceButton";
import { FindingCard, ResearcherAvatar, researcherColor } from "@/components/research/bits";
import { useIdeaStore } from "@/lib/store";
import { useVoiceInput } from "@/lib/useVoiceInput";
import { uid, now } from "@/lib/id";
import {
  addUserMission,
  continueResearch,
  createSession,
  domainStatus,
  investigateRabbitHole,
  meaningfulFindings,
  plural,
  postponeRabbitHole,
  progress,
  startResearch,
  topFindings,
} from "@/lib/research/director";
import { askTeam, openMeeting, replyInMeeting, researchCapabilities, type Capabilities } from "@/lib/research/client";
import { RESEARCH_TEAM, RESEARCHER_BY_ID, SIGNAL_SCAN, type ResearcherId } from "@/lib/research/team";
import type { ResearchSession, TeamLine } from "@/lib/research/types";
import type { Idea } from "@/lib/types";

/**
 * Your research team's room. It starts as a meeting — they've read everything
 * about the idea, say what they're curious about, ask what you want looked at,
 * and fold your answer into the plan — then they go to work in the background
 * and this becomes their board: the joint signal scan, each researcher's desk
 * filling up live, the moments they connect each other's findings, rabbit holes
 * for you to decide on, the top 6 once there's enough to say, the full
 * investigation behind that, and a line to talk to them at any point.
 */

/** A beat between meeting lines: enough to follow, quick enough to feel like a conversation. */
function meetingBeat(text: string): number {
  if (prefersReducedMotion()) return 0;
  return Math.min(5200, 1100 + text.length * 30);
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

  return (
    <main className="relative min-h-dvh">
      <SceneBackdrop src="/scenes/study-blur.webp" overlay="bg-gradient-to-b from-warmbg/70 via-warmbg/85 to-warmbg/95" />
      <div className="relative z-10 mx-auto max-w-5xl px-4 pb-40 pt-5 sm:px-8">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-block rounded-full bg-paper/85 pr-3 shadow-card backdrop-blur">
            <BackLink href={`/idea/${idea.id}`}>Observatory</BackLink>
          </div>
          <p className="hidden rounded-full bg-paper/80 px-3 py-1 text-xs text-navy/70 shadow-card backdrop-blur sm:block">
            <span aria-hidden>🔬</span> The research room · <span className="italic">a big board of clues, three desks, a lot of open tabs</span>
          </p>
        </div>
        <header className="mt-4">
          <p className="label-eyebrow">Your research team</p>
          <h1 className="font-display text-2xl font-semibold leading-tight text-ink sm:text-3xl">{idea.structure.headline}</h1>
        </header>
        {session ? <Room idea={idea} session={session} /> : <div className="mt-6 h-64 animate-pulse rounded-3xl bg-stone/40" />}
      </div>
      <ObservatoryPhone idea={idea} variant="pocket" />
    </main>
  );
}

function Room({ idea, session }: { idea: Idea; session: ResearchSession }) {
  const [view, setView] = useState<"meeting" | "work">(session.status === "meeting" ? "meeting" : "work");
  const [caps, setCaps] = useState<Capabilities | null>(null);
  useEffect(() => {
    void researchCapabilities().then(setCaps);
  }, []);
  return view === "meeting" ? (
    <Meeting idea={idea} session={session} caps={caps} onDone={() => setView("work")} />
  ) : (
    <Workspace idea={idea} session={session} caps={caps} />
  );
}

// ---- The meeting ------------------------------------------------------------------

function Meeting({
  idea,
  session,
  caps,
  onDone,
}: {
  idea: Idea;
  session: ResearchSession;
  caps: Capabilities | null;
  onDone: () => void;
}) {
  const update = useIdeaStore((s) => s.updateResearch);
  const lines = session.meeting;
  const [shown, setShown] = useState(lines.length);
  const [awaiting, setAwaiting] = useState(false);
  const [input, setInput] = useState("");
  const asked = useRef(false);
  const scroller = useRef<HTMLDivElement | null>(null);

  const set = (change: (s: ResearchSession) => ResearchSession) => update(idea.id, session.id, change);
  const append = (drafts: { speaker: TeamLine["speaker"]; text: string }[]) =>
    set((s) => ({ ...s, meeting: [...s.meeting, ...drafts.map((d) => ({ id: uid("tl"), speaker: d.speaker, text: d.text, createdAt: now() }))] }));

  // They open the meeting (once).
  useEffect(() => {
    if (lines.length || asked.current) return;
    asked.current = true;
    setAwaiting(true);
    void openMeeting(session)
      .then((l) => append(l))
      .finally(() => setAwaiting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lines land one after another, each after the previous has had a moment.
  const pending = lines[shown];
  useEffect(() => {
    if (!pending) return;
    if (pending.speaker === "user") {
      setShown((n) => n + 1);
      return;
    }
    const prev = lines[shown - 1];
    const t = setTimeout(() => setShown((n) => n + 1), prev && prev.speaker !== "user" ? meetingBeat(prev.text) : 500);
    return () => clearTimeout(t);
  }, [pending, shown, lines]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [shown, awaiting]);

  const revealing = shown < lines.length;
  const userSpoke = lines.some((l) => l.speaker === "user");
  const researching = session.status !== "meeting";

  // Once they've said their plan, they go off to work.
  useEffect(() => {
    if (!researching || revealing || awaiting) return;
    const t = setTimeout(onDone, prefersReducedMotion() ? 0 : 1800);
    return () => clearTimeout(t);
  }, [researching, revealing, awaiting, onDone]);

  async function answer(text: string) {
    if (awaiting || userSpoke) return;
    const said = text.trim() || "Nothing specific. Go ahead.";
    append([{ speaker: "user", text: said }]);
    setInput("");
    setAwaiting(true);
    try {
      const reply = await replyInMeeting(session, text.trim());
      append(reply.lines);
      // The plan is made and they start working straight away (in the background).
      set((s) => startResearch(s, reply.priorities));
    } finally {
      setAwaiting(false);
    }
  }

  const voice = useVoiceInput((t, isFinal, engine) => {
    if (!isFinal) return;
    if (engine === "openai") void answer([input.trim(), t].filter(Boolean).join(" "));
    else setInput((p) => (p ? `${p} ${t}` : t));
  });

  const visible = lines.slice(0, shown);
  const speaking = [...visible].reverse().find((l) => l.speaker !== "user")?.speaker as ResearcherId | undefined;

  return (
    <section aria-label="Meeting with your research team" className="mt-5">
      {/* The three of them, around the board */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {RESEARCH_TEAM.map((r) => {
          const t = researcherColor(r.id);
          const active = speaking === r.id && !awaiting;
          return (
            <div
              key={r.id}
              className={`rounded-2xl border bg-paper/85 p-3 text-center shadow-card backdrop-blur transition-transform duration-300 sm:p-4 ${
                active ? "-translate-y-1" : ""
              }`}
              style={{ borderColor: active ? t.base : `${t.base}33` }}
            >
              <ResearcherAvatar id={r.id} size={52} working={awaiting} className="mx-auto" />
              <p className="mt-2 font-semibold leading-tight" style={{ color: t.ink }}>
                {r.name}
              </p>
              <p className="text-[11px] leading-tight text-navy/60 sm:text-xs">{r.title}</p>
              <p className="mt-2 hidden text-sm italic text-ink/70 sm:block">&ldquo;{r.pitch}&rdquo;</p>
            </div>
          );
        })}
      </div>

      {/* What's said */}
      <div className="card mt-4 bg-paper/90 p-3 backdrop-blur sm:p-5">
        <div ref={scroller} className="scroll-slim max-h-[46dvh] space-y-3 overflow-y-auto pr-1" aria-live="polite">
          {visible.map((l, i) => (
            <MeetingLine key={l.id} line={l} latest={i === visible.length - 1} />
          ))}
          {awaiting && (
            <p className="flex items-center gap-2 pl-1 text-sm text-navy/55">
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-1.5 w-1.5 animate-dotbounce rounded-full bg-indigo/60" style={{ animationDelay: `${i * 0.18}s` }} />
                ))}
              </span>
              {userSpoke ? "They're working your points into the plan…" : "They're going through your notes…"}
            </p>
          )}
        </div>
        {revealing && !awaiting && (
          <button onClick={() => setShown(lines.length)} className="btn-quiet mt-2 !px-3 !py-1 text-xs">
            ⏩ Skip ahead
          </button>
        )}

        {/* Your turn: what should they look at? */}
        {!userSpoke && lines.length > 0 && !revealing && !awaiting && (
          <div className="mt-4 border-t border-stone/70 pt-4">
            <label htmlFor="brief" className="text-sm font-medium text-ink">
              Anything you want them to look at? A worry, a rumour, a question you&apos;ve always had.
            </label>
            <textarea
              id="brief"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void answer(input);
                }
              }}
              rows={2}
              placeholder="e.g. I particularly want to know whether hospitals would actually pay for this. I've heard a company in Germany does something similar."
              className="mt-2 w-full resize-none rounded-xl border border-stone bg-paper p-3 text-ink outline-none placeholder:text-navy/35 focus:border-indigo/50"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <VoiceButton voice={voice} compact stopLabel="done" />
                <button onClick={() => void answer("")} className="btn-quiet !py-2 text-sm">
                  Nothing specific, go ahead
                </button>
              </div>
              <button onClick={() => void answer(input)} disabled={!input.trim()} className="btn-primary !py-2">
                Tell the team
              </button>
            </div>
            <VoiceNote voice={voice} />
          </div>
        )}
        {researching && !revealing && !awaiting && (
          <p className="mt-4 animate-risein text-center text-sm text-navy/60">They&apos;re off to work. Opening their board…</p>
        )}
      </div>
      {caps && !caps.web && (
        <p className="mt-3 text-center text-xs text-navy/55">
          🔌 Live web search isn&apos;t switched on, so the team can only reason from what you&apos;ve told them — and will say so.
        </p>
      )}
    </section>
  );
}

function MeetingLine({ line, latest }: { line: TeamLine; latest: boolean }) {
  if (line.speaker === "user") {
    return (
      <div className="flex animate-risein justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo px-4 py-2.5 text-paper">{line.text}</p>
      </div>
    );
  }
  const r = RESEARCHER_BY_ID[line.speaker];
  const t = researcherColor(r.id);
  return (
    <div className="flex animate-risein items-end gap-2.5">
      <ResearcherAvatar id={r.id} size={36} />
      <div className="max-w-[88%]">
        <p className="mb-0.5 text-xs font-semibold" style={{ color: t.ink }}>
          {r.name} <span className="font-normal text-navy/50">· {r.title}</span>
        </p>
        <div className="rounded-2xl rounded-bl-md border bg-paper px-4 py-2.5 text-ink shadow-card" style={{ borderColor: `${t.base}40` }}>
          {latest ? <SpokenText text={line.text} /> : <Inline text={line.text} />}
        </div>
      </div>
    </div>
  );
}

// ---- The workspace ------------------------------------------------------------------

function Workspace({ idea, session, caps }: { idea: Idea; session: ResearchSession; caps: Capabilities | null }) {
  const update = useIdeaStore((s) => s.updateResearch);
  const set = (change: (s: ResearchSession) => ResearchSession) => update(idea.id, session.id, change);
  const params = useSearchParams();
  const focusId = params.get("f") ?? undefined;
  const [full, setFull] = useState(false);
  const top = useMemo(() => (session.topAnnounced || session.status === "complete" ? topFindings(session) : []), [session]);
  const p = progress(session);
  const complete = session.status === "complete";
  const talkRef = useRef<HTMLTextAreaElement | null>(null);

  // A notification opens straight into its discovery.
  useEffect(() => {
    if (!focusId) return;
    if (!top.some((f) => f.id === focusId)) setFull(true);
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

  return (
    <div className="mt-5 space-y-6">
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
                {complete ? "Investigation complete" : "Investigating"}
              </p>
              <p aria-live="polite" className="font-medium text-ink">
                {p.milestone}
              </p>
            </div>
          </div>
          <span className="chip bg-warmbg text-navy/70">
            {p.missionsDone} of {p.missionsTotal} lines of inquiry · {plural(meaningfulFindings(session).length, "finding")}
          </span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone/60" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Investigation progress">
          <div className="h-full rounded-full bg-gradient-to-r from-coral via-indigo to-teal transition-[width] duration-700" style={{ width: `${Math.max(p.pct, 4)}%` }} />
        </div>
        {noWeb && (
          <p className="mt-3 rounded-xl bg-amber-soft/70 px-3 py-2 text-xs text-[#7A5418]">
            🔌 Live web research isn&apos;t switched on, so the team is working only from what you&apos;ve told them. Nothing here comes from the outside world unless it shows a source; what they can&apos;t check stays an open question.
          </p>
        )}
      </section>

      {/* Step 0: the signal scan, together */}
      <section aria-label="Signal scan" className="card overflow-hidden bg-paper/90 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone/60 bg-gradient-to-r from-coral-soft/60 via-indigo-soft/50 to-teal-soft/60 px-5 py-3">
          <p className="font-display text-lg font-semibold text-ink">
            {SIGNAL_SCAN.emoji} {SIGNAL_SCAN.title} <span className="text-sm font-normal text-navy/60">· all three, together</span>
          </p>
          <p className="text-sm italic text-navy/70">&ldquo;{SIGNAL_SCAN.mission}&rdquo;</p>
        </div>
        <ol className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {SIGNAL_SCAN.questions.map((q, i) => {
            const hit = scanFindings.find((f) => f.signal === q.key);
            const scanning = scanMission?.status === "running" || scanMission?.status === "pending";
            return (
              <li key={q.key} className={`rounded-xl border p-3 ${hit ? "border-moss/40 bg-moss-soft/40" : "border-stone/70 bg-warmbg/50"}`}>
                <p className="text-xs font-semibold text-navy/70">
                  <span aria-hidden>{hit ? "✓" : scanning ? "…" : "○"}</span> {i + 1}. {q.label}
                </p>
                <p className="mt-1 text-sm text-ink/80">{hit ? <Inline text={short(hit.statement, 150)} /> : <span className="italic text-navy/45">{q.question}</span>}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Each researcher's desk */}
      <section aria-label="What each researcher is finding" className="grid gap-4 lg:grid-cols-3">
        {RESEARCH_TEAM.map((r) => (
          <Desk key={r.id} id={r.id} session={session} focusId={focusId} />
        ))}
      </section>

      {/* When they connect each other's findings */}
      {session.moments.length > 0 && (
        <section aria-label="The team talking it through" className="card bg-paper/90 p-5 backdrop-blur">
          <p className="label-eyebrow">🧵 At the board</p>
          <div className="mt-3 space-y-4">
            {session.moments.slice(-2).map((mo) => (
              <div key={mo.id} className="space-y-2">
                {mo.lines.map((l, i) => (
                  <MeetingLine key={i} line={{ id: `${mo.id}-${i}`, speaker: l.researcherId, text: l.text, createdAt: mo.createdAt }} latest={false} />
                ))}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Rabbit holes: your call */}
      {session.rabbitHoles.length > 0 && (
        <section id="rabbit-holes" aria-label="Rabbit holes" className="scroll-mt-20 space-y-3">
          {session.rabbitHoles.map((rh) => {
            const t = researcherColor(rh.researcherId);
            return (
              <div key={rh.id} className="rounded-2xl border-2 border-dashed bg-paper/90 p-4 shadow-card backdrop-blur" style={{ borderColor: `${t.base}66` }}>
                <p className="text-[11px] font-bold uppercase tracking-wider text-navy/60">
                  🕳️ Rabbit hole {rh.recommended && rh.status === "open" && <span className="ml-1 normal-case text-indigo">· the team thinks it&apos;s worth it</span>}
                </p>
                <p className="mt-1 font-display text-lg font-semibold text-ink">{rh.title}</p>
                <p className="mt-1 text-sm text-navy/70">
                  <span className="font-semibold" style={{ color: t.ink }}>
                    {RESEARCHER_BY_ID[rh.researcherId].name}:
                  </span>{" "}
                  {rh.why}
                </p>
                {rh.status === "open" || rh.status === "later" ? (
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => set((s) => investigateRabbitHole(s, rh.id))} className="btn-primary !py-1.5 text-sm">
                      Investigate
                    </button>
                    {rh.status === "open" && (
                      <button onClick={() => set((s) => postponeRabbitHole(s, rh.id))} className="btn-ghost !py-1.5 text-sm">
                        Later
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-xs font-medium text-navy/60">
                    {rh.status === "investigating" ? "🔎 Investigating now…" : "✓ Investigated — see the findings"}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* The top 6 */}
      <section id="top" aria-label="Top findings" className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="label-eyebrow">🗂️ Top findings</p>
            <h2 className="font-display text-2xl font-semibold text-ink">{top.length ? "The six things that matter most so far" : "Coming together…"}</h2>
          </div>
          {top.length > 0 && <p className="text-xs text-navy/55">Ranked by how much they change what you know, not by who found them.</p>}
        </div>
        {top.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {top.map((f, i) => (
              <FindingCard key={f.id} f={f} session={session} rank={i + 1} highlight={f.id === focusId} />
            ))}
          </div>
        ) : (
          <p className="card bg-paper/85 p-5 text-sm text-navy/65 backdrop-blur">
            The top findings appear once the team has enough to say — {meaningfulFindings(session).length} of 6 so far. You don&apos;t need to wait here: they&apos;ll text you.
          </p>
        )}
        <button onClick={() => setFull((v) => !v)} aria-expanded={full} className="btn-ghost mt-4 w-full justify-center sm:w-auto">
          {full ? "Hide the full investigation" : `🔍 Explore the full investigation (${session.findings.length} findings)`}
        </button>
      </section>

      {full && <FullInvestigation session={session} focusId={focusId} />}

      {complete && session.synthesis && (
        <Summary idea={idea} session={session} onTalk={() => talkRef.current?.focus()} onContinue={() => set(continueResearch)} />
      )}

      <TeamRoom idea={idea} session={session} inputRef={talkRef} />
    </div>
  );
}

const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);

function Desk({ id, session, focusId }: { id: ResearcherId; session: ResearchSession; focusId?: string }) {
  const r = RESEARCHER_BY_ID[id];
  const t = researcherColor(id);
  const status = domainStatus(session, id);
  const mine = session.findings.filter((f) => f.researcherId === id).reverse();
  const [more, setMore] = useState(false);
  const shown = more ? mine : mine.slice(0, 3);
  return (
    <div className="card flex flex-col overflow-hidden bg-paper/90 backdrop-blur">
      <div className="flex items-center gap-3 border-b px-4 py-3" style={{ backgroundColor: `${t.soft}`, borderColor: `${t.base}33` }}>
        <ResearcherAvatar id={id} size={44} working={status.active} />
        <div className="min-w-0">
          <p className="font-semibold leading-tight" style={{ color: t.ink }}>
            {r.name} <span className="text-xs font-normal text-navy/60">· {r.title}</span>
          </p>
          <p aria-live="polite" className="truncate text-sm text-ink/80">
            {status.headline}
          </p>
        </div>
      </div>
      <div className="flex-1 space-y-2 p-3">
        {status.lines[0] && mine.length > 1 && <p className="px-1 text-xs font-medium text-navy/60">{status.lines[0]}</p>}
        {shown.length ? (
          shown.map((f) => <FindingCard key={f.id} f={f} session={session} compact highlight={f.id === focusId} />)
        ) : (
          <p className="px-1 py-4 text-center text-sm italic text-navy/45">Nothing pinned yet.</p>
        )}
        {mine.length > 3 && (
          <button onClick={() => setMore((v) => !v)} className="btn-quiet w-full justify-center !py-1 text-xs">
            {more ? "Show fewer" : `+${mine.length - 3} more`}
          </button>
        )}
      </div>
    </div>
  );
}

function FullInvestigation({ session, focusId }: { session: ResearchSession; focusId?: string }) {
  const unknowns = session.findings.filter((f) => f.kind === "unknown");
  return (
    <section aria-label="The full investigation" className="card space-y-6 bg-paper/95 p-5 backdrop-blur sm:p-6">
      <div>
        <p className="label-eyebrow">🔍 The full investigation</p>
        <p className="text-sm text-navy/65">Everything the team found, where it came from, and what they set aside.</p>
      </div>

      {RESEARCH_TEAM.map((r) => {
        const mine = session.findings.filter((f) => f.researcherId === r.id);
        if (!mine.length) return null;
        return (
          <div key={r.id}>
            <p className="mb-2 flex items-center gap-2 font-semibold text-ink">
              <ResearcherAvatar id={r.id} size={26} /> {r.name} · {r.title} <span className="text-sm font-normal text-navy/50">({mine.length})</span>
            </p>
            <div className="grid gap-2 md:grid-cols-2">
              {mine.map((f) => (
                <FindingCard key={f.id} f={f} session={session} highlight={f.id === focusId} />
              ))}
            </div>
          </div>
        );
      })}

      {session.contradictions.length > 0 && (
        <Block title="⚖️ Where the evidence conflicts">
          {session.contradictions.map((c) => (
            <li key={c.id}>{c.summary}</li>
          ))}
        </Block>
      )}
      {unknowns.length > 0 && (
        <Block title="❓ Still unknown">
          {unknowns.map((f) => (
            <li key={f.id}>{f.statement}</li>
          ))}
        </Block>
      )}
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
      {session.discarded.length > 0 && (
        <Block title="🗑️ Discarded leads">
          {session.discarded.map((d, i) => (
            <li key={i}>
              <span className="text-navy/80">{d.statement}</span> <span className="text-xs text-navy/50">— {RESEARCHER_BY_ID[d.researcherId].name}: {d.reason}</span>
            </li>
          ))}
        </Block>
      )}
    </section>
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
  onTalk,
  onContinue,
}: {
  idea: Idea;
  session: ResearchSession;
  onTalk: () => void;
  onContinue: () => void;
}) {
  const syn = session.synthesis!;
  const openHole = session.rabbitHoles.find((r) => r.status === "open" || r.status === "later");
  return (
    <section id="summary" aria-label="What the investigation found" className="scroll-mt-20 overflow-hidden rounded-3xl bg-gradient-to-br from-indigo via-indigo-deep to-[#2E2785] p-6 text-paper shadow-lift">
      <p className="text-[11px] font-bold uppercase tracking-wider text-paper/70">Investigation complete</p>
      <h2 className="mt-1 font-display text-2xl font-semibold">
        {meaningfulFindings(session).length} meaningful findings{session.webResearch ? ` from ${session.sources.length} sources` : ""}.
      </h2>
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
        <button onClick={onTalk} className="btn !py-2 bg-paper text-indigo-deep hover:bg-warmbg">
          💬 Talk to the team
        </button>
        {openHole && (
          <a href="#rabbit-holes" className="btn !py-2 border border-white/30 text-paper hover:bg-white/10">
            🕳️ Investigate a rabbit hole
          </a>
        )}
        <Link href={`/idea/${idea.id}/talk/end_user`} className="btn !py-2 border border-white/30 text-paper hover:bg-white/10">
          👤 Talk to a customer
        </Link>
        <Link href={`/idea/${idea.id}/talk/${syn.nextBest.personaId === "tech_expert" ? "tech_expert" : "domain_expert"}`} className="btn !py-2 border border-white/30 text-paper hover:bg-white/10">
          🧑‍🔬 Talk to an expert
        </Link>
        <Link href={`/idea/${idea.id}/talk/experiment_designer`} className="btn !py-2 border border-white/30 text-paper hover:bg-white/10">
          🧪 Run an experiment
        </Link>
        <button onClick={onContinue} className="btn !py-2 border border-white/30 text-paper hover:bg-white/10">
          🔁 Continue researching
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

// ---- Talking to the team ----------------------------------------------------------------

function TeamRoom({
  idea,
  session,
  inputRef,
}: {
  idea: Idea;
  session: ResearchSession;
  inputRef: React.RefObject<HTMLTextAreaElement>;
}) {
  const update = useIdeaStore((s) => s.updateResearch);
  const [input, setInput] = useState("");
  const [awaiting, setAwaiting] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [session.chat.length, awaiting]);

  async function send(text: string) {
    const said = text.trim();
    if (!said || awaiting) return;
    const userLine: TeamLine = { id: uid("tl"), speaker: "user", text: said, createdAt: now() };
    update(idea.id, session.id, (s) => ({ ...s, chat: [...s.chat, userLine] }));
    setInput("");
    setAwaiting(true);
    try {
      const latest = useIdeaStore.getState().ideas[idea.id]?.research?.find((r) => r.id === session.id) ?? session;
      const answer = await askTeam(latest, said);
      update(idea.id, session.id, (s) => {
        let next: ResearchSession = {
          ...s,
          chat: [...s.chat, ...answer.lines.map((l) => ({ id: uid("tl"), speaker: l.speaker, text: l.text, createdAt: now() }))],
        };
        // "Can you check …" becomes work for whoever owns it; they'll get on it in the background.
        if (answer.newMission) next = addUserMission(next, answer.newMission.question, answer.newMission.researcherId);
        return next;
      });
    } finally {
      setAwaiting(false);
    }
  }

  const voice = useVoiceInput((t, isFinal, engine) => {
    if (!isFinal) return;
    if (engine === "openai") void send([input.trim(), t].filter(Boolean).join(" "));
    else setInput((p) => (p ? `${p} ${t}` : t));
  });

  return (
    <section aria-label="Talk to the research team" className="sticky bottom-0 z-30 -mx-4 px-4 pb-3 sm:-mx-8 sm:px-8">
      <div className="rounded-2xl border border-stone bg-paper/95 p-3 shadow-lift backdrop-blur">
        {session.chat.length > 0 && (
          <div ref={scroller} className="scroll-slim mb-2 max-h-[34dvh] space-y-2.5 overflow-y-auto border-b border-stone/60 pb-3 pr-1" aria-live="polite">
            {session.chat.slice(-12).map((l, i, arr) => (
              <MeetingLine key={l.id} line={l} latest={i === arr.length - 1} />
            ))}
          </div>
        )}
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          rows={1}
          aria-label="Message to your research team"
          placeholder={awaiting ? "They're looking through their notes…" : "Ask the team anything, or tell them what to check…"}
          className="w-full resize-none bg-transparent p-2 text-ink outline-none placeholder:text-navy/40"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <VoiceButton voice={voice} compact stopLabel="done, ask" />
            <span className="hidden text-xs text-navy/50 sm:inline">No need to say who — the right person answers (or @Leila, @Nadia, @Rin).</span>
          </div>
          <button onClick={() => void send(input)} disabled={!input.trim() || awaiting} className="btn-primary !py-2">
            {awaiting ? "…" : "Ask"}
          </button>
        </div>
        <VoiceNote voice={voice} />
      </div>
    </section>
  );
}
