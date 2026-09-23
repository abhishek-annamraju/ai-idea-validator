"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useIdeaStore } from "@/lib/store";
import { generateMessages } from "@/lib/client";
import { recommendNext } from "@/lib/recommend";
import { callName, getPersona } from "@/lib/personas";
import { prefersReducedMotion } from "@/components/ChatBits";
import { token } from "@/lib/palette";
import {
  dueTrigger,
  fallbackMessage,
  getSender,
  makeMessage,
  quickReplies,
  threadAction,
  threadsOf,
  type MessageSender,
  type ThreadSummary,
  type TriggerPlan,
} from "@/lib/messages";
import type { Idea, InvestigationMessage } from "@/lib/types";

/**
 * Your phone, resting on the desk in your Observatory. The people in your
 * investigation text you here: your buddies once they've read the idea, a
 * mentor after their visit. At rest it peeks up from the bottom edge; when
 * something arrives it buzzes and rises a little. Tap it to pick it up.
 */

const YOU: Pick<MessageSender, "id" | "name" | "type"> = { id: "you", name: "You", type: "you" };

/** Generations already under way (survives re-renders and remounts). */
const inflight = new Set<string>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function clock(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Watches the journey and sends the next text when it's due. */
function useMessageTriggers(idea: Idea): string | null {
  const addMessages = useIdeaStore((s) => s.addMessages);
  const [pendingThread, setPendingThread] = useState<string | null>(null);
  const plan = dueTrigger(idea);
  const key = plan ? `${idea.id}:${plan.trigger}` : null;

  useEffect(() => {
    if (!plan || !key || inflight.has(key)) return;
    inflight.add(key);
    void deliver(idea, plan, addMessages, setPendingThread).finally(() => inflight.delete(key));
    // `key` captures everything that matters: which idea, which moment in the journey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return pendingThread;
}

async function deliver(
  idea: Idea,
  plan: TriggerPlan,
  addMessages: (ideaId: string, m: InvestigationMessage[]) => void,
  setPending: (t: string | null) => void,
) {
  const now = new Date();
  const reduced = prefersReducedMotion();
  // Give the moment room: texts arrive a little after you land, not instantly.
  const settle = reduced ? 0 : plan.trigger === "buddies_arrival" ? 2500 : plan.trigger === "mentor_followup" ? 3500 : 1800;
  const started = Date.now();

  const ended = idea.conversations.filter((c) => c.endedAt && c.result);
  const last = ended[ended.length - 1];
  const lastPersona = last ? getPersona(last.personaId) : undefined;
  const threadSoFar = (idea.messages ?? []).filter((m) => m.threadId === plan.threadId);
  const rec = recommendNext(idea);

  if (plan.trigger === "mentor_confirm") setPending(plan.threadId);
  let res: Awaited<ReturnType<typeof generateMessages>> | null = null;
  try {
    res = await generateMessages({
      trigger: plan.trigger,
      senderIds: plan.senderIds,
      idea: {
        mode: idea.mode,
        headline: idea.structure.headline,
        pitch: idea.rawInput,
        understanding: idea.structure.understanding,
        openQuestions: idea.unknowns.filter((u) => !u.resolved).map((u) => u.question),
        openAssumptions: idea.assumptions.filter((a) => !a.tested).map((a) => a.statement),
      },
      lastConversation:
        last?.result && lastPersona
          ? { with: callName(lastPersona), before: last.result.before, after: last.result.after, changes: last.result.changes.slice(0, 4) }
          : undefined,
      reason: `The biggest open uncertainty now is ${rec.uncertaintyLabel.toLowerCase()}.`,
      thread: threadSoFar.map((m) => ({ from: m.senderName, content: m.content })),
      localHour: now.getHours(),
      localTime: now.toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" }),
    });
  } catch {
    res = null; // fall back below; the phone never breaks the Observatory
  }

  await sleep(Math.max(0, settle - (Date.now() - started)));
  for (const [i, senderId] of plan.senderIds.entries()) {
    const sender = getSender(senderId);
    if (!sender) continue;
    if (i > 0 && !reduced) {
      setPending(plan.threadId);
      await sleep(3500); // the second friend replies a moment later
    }
    const got = res?.messages.find((m) => m.senderId === senderId);
    const content = got?.message || fallbackMessage(plan.trigger, i, now.getHours());
    addMessages(idea.id, [
      makeMessage(idea, plan.threadId, sender, content, {
        trigger: plan.trigger,
        tone: got?.tone,
        purpose: got?.purpose,
        live: Boolean(res?.live && got),
      }),
    ]);
  }
  setPending(null);
}

export function ObservatoryPhone({ idea }: { idea: Idea }) {
  const addMessages = useIdeaStore((s) => s.addMessages);
  const markThreadRead = useIdeaStore((s) => s.markThreadRead);
  const pendingThread = useMessageTriggers(idea);

  const threads = threadsOf(idea);
  const unread = threads.reduce((n, t) => n + t.unread, 0);
  const latest = threads[0]?.last;
  const latestUnread = threads.find((t) => t.unread > 0)?.last;

  const [open, setOpen] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [buzzKey, setBuzzKey] = useState(0);
  const [announce, setAnnounce] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const phoneButton = useRef<HTMLButtonElement | null>(null);

  // The clock on the lock screen.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // A new text: buzz (gently) and let screen readers know.
  const count = idea.messages?.length ?? 0;
  const prevCount = useRef(count);
  useEffect(() => {
    if (count > prevCount.current && latest && latest.senderType !== "you") {
      if (!open) setBuzzKey((k) => k + 1);
      setAnnounce(`New message from ${latest.senderName}`);
    }
    prevCount.current = count;
  }, [count, latest, open]);

  const current = open ? (threads.find((t) => t.threadId === threadId) ?? (threads.length === 1 ? threads[0] : null)) : null;

  // Reading a thread marks it read, including texts that land while it's open.
  useEffect(() => {
    if (current && current.unread > 0) markThreadRead(idea.id, current.threadId);
  }, [current, idea.id, markThreadRead]);

  // Esc puts the phone down, wherever focus happens to be (quick replies vanish once used).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") putDown();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function pickUp() {
    setThreadId(latestUnread?.threadId ?? (threads.length === 1 ? threads[0].threadId : null));
    setOpen(true);
  }
  function putDown() {
    setOpen(false);
    requestAnimationFrame(() => phoneButton.current?.focus());
  }
  function reply(thread: ThreadSummary, text: string) {
    addMessages(idea.id, [makeMessage(idea, thread.threadId, YOU, text, { trigger: "user_reply", live: false })]);
  }

  const peekSender = latestUnread ? getSender(latestUnread.senderId) : undefined;

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>

      {/* Resting on the desk */}
      {!open && (
        <div className="pointer-events-none fixed bottom-0 right-3 z-30 sm:right-8">
          {latestUnread && (
            <p
              key={latestUnread.id}
              // sits just above the part of the phone that's showing (half of it, while there's news)
              className="pointer-events-auto absolute bottom-[128px] right-0 z-10 w-max animate-pop rounded-full bg-paper/95 px-3 py-1.5 text-xs font-medium text-ink shadow-lift backdrop-blur sm:bottom-[180px] sm:text-sm"
            >
              <span aria-hidden>💬</span> New message from {latestUnread.senderName}
            </p>
          )}
          <button
            ref={phoneButton}
            onClick={pickUp}
            aria-label={
              unread
                ? `Your phone: ${unread} new message${unread > 1 ? "s" : ""}, latest from ${latestUnread?.senderName}. Open messages.`
                : "Your phone. Open messages."
            }
            className={`pointer-events-auto relative ml-auto block origin-bottom rotate-[-7deg] transition-transform duration-500 ease-out hover:translate-y-[46%] focus-visible:translate-y-[40%] ${
              unread ? "translate-y-[50%]" : "translate-y-[64%]"
            }`}
          >
            <div key={buzzKey} className={buzzKey ? "animate-buzz" : ""}>
              <PhoneFrame className="h-[230px] w-[114px] sm:h-[330px] sm:w-[164px]" small>
                <LockScreen now={now} message={latestUnread ?? latest} sender={peekSender ?? (latest ? getSender(latest.senderId) : undefined)} unread={Boolean(latestUnread)} />
              </PhoneFrame>
            </div>
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-coral px-1.5 text-xs font-semibold text-white shadow-card">
                {unread}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Picked up */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Messages"
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/25 p-3 backdrop-blur-[2px] sm:items-center sm:justify-end sm:p-8"
          onClick={(e) => e.target === e.currentTarget && putDown()}
        >
          <div className="relative animate-phoneup">
            <button
              onClick={putDown}
              autoFocus
              className="absolute -top-11 right-0 rounded-full bg-paper/90 px-3 py-1.5 text-sm font-medium text-ink shadow-card hover:bg-paper"
            >
              Put phone down ✕
            </button>
            <PhoneFrame className="h-[min(720px,84dvh)] w-[min(92vw,360px)]">
              <div className="flex h-full flex-col bg-[#F7F7F8] pt-11">
                {current ? (
                  <Thread
                    idea={idea}
                    thread={current}
                    typing={pendingThread === current.threadId}
                    onBack={threads.length > 1 ? () => setThreadId(null) : putDown}
                    onReply={(t) => reply(current, t)}
                    onGo={putDown}
                  />
                ) : (
                  <Inbox threads={threads} onPick={setThreadId} />
                )}
              </div>
            </PhoneFrame>
          </div>
        </div>
      )}
    </>
  );
}

/** A modern smartphone, drawn in CSS. */
function PhoneFrame({ children, className, small }: { children: React.ReactNode; className: string; small?: boolean }) {
  return (
    <div
      className={`relative rounded-[2.4rem] bg-gradient-to-br from-[#5d5b58] via-[#2c2b2a] to-[#4a4845] p-[5px] shadow-[0_25px_60px_-15px_rgba(23,32,42,0.55)] ${
        small ? "!rounded-[1.9rem] sm:!rounded-[2.2rem]" : ""
      } ${className}`}
    >
      <div className={`relative h-full w-full overflow-hidden rounded-[2.1rem] bg-black p-[3px] ${small ? "!rounded-[1.65rem] sm:!rounded-[1.95rem]" : ""}`}>
        <div className={`relative h-full w-full overflow-hidden rounded-[1.9rem] ${small ? "!rounded-[1.45rem] sm:!rounded-[1.75rem]" : ""}`}>
          {children}
          {/* the dynamic island */}
          <div aria-hidden className="absolute left-1/2 top-2 z-20 h-[18px] w-[32%] -translate-x-1/2 rounded-full bg-black" />
        </div>
      </div>
      {/* side buttons */}
      <span aria-hidden className="absolute -right-[3px] top-[26%] h-[12%] w-[3px] rounded-r bg-[#3a3937]" />
      <span aria-hidden className="absolute -left-[3px] top-[20%] h-[8%] w-[3px] rounded-l bg-[#3a3937]" />
      <span aria-hidden className="absolute -left-[3px] top-[31%] h-[8%] w-[3px] rounded-l bg-[#3a3937]" />
    </div>
  );
}

function LockScreen({
  now,
  message,
  sender,
  unread,
}: {
  now: number;
  message?: InvestigationMessage;
  sender?: MessageSender;
  unread: boolean;
}) {
  const d = new Date(now);
  return (
    <div className="relative h-full w-full bg-[url('/scenes/study-blur.webp')] bg-cover bg-center text-white">
      <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/5 to-black/30" />
      <div className="relative pt-7 text-center sm:pt-9">
        <p className="text-[9px] font-medium opacity-90 sm:text-[11px]">
          {d.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}
        </p>
        <p className="text-[28px] font-semibold leading-none tracking-tight sm:text-[40px]">
          {d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M/i, "")}
        </p>
      </div>
      {message && sender && (
        <div
          key={message.id}
          className={`relative mx-1.5 mt-3 animate-pop rounded-xl bg-white/80 p-1.5 text-left text-ink shadow backdrop-blur sm:mx-2 sm:mt-4 sm:rounded-2xl sm:p-2 ${
            unread ? "" : "opacity-70"
          }`}
        >
          <div className="flex items-center gap-1">
            <Avatar sender={sender} size={14} />
            <span className="truncate text-[8px] font-semibold sm:text-[10px]">{message.senderName}</span>
            <span className="ml-auto shrink-0 text-[7px] text-navy/55 sm:text-[9px]">{clock(message.timestamp)}</span>
          </div>
          <p className="mt-0.5 line-clamp-2 text-[8px] leading-snug sm:line-clamp-3 sm:text-[10px]">{message.content.replace(/\n+/g, " ")}</p>
        </div>
      )}
    </div>
  );
}

function Avatar({ sender, size }: { sender?: MessageSender; size: number }) {
  if (!sender) return <span className="inline-block shrink-0 rounded-full bg-stone" style={{ width: size, height: size }} />;
  if (sender.avatar.kind === "image") {
    return (
      <span className="inline-block shrink-0 overflow-hidden rounded-full bg-indigo-soft" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sender.avatar.src} alt="" className="h-full w-full object-cover object-top" />
      </span>
    );
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, fontSize: size * 0.55, backgroundColor: token(sender.avatar.token).soft }}
      aria-hidden
    >
      {sender.avatar.emoji}
    </span>
  );
}

function StatusBar() {
  const [t, setT] = useState(() => clock(Date.now()));
  useEffect(() => {
    const i = setInterval(() => setT(clock(Date.now())), 30_000);
    return () => clearInterval(i);
  }, []);
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 z-10 flex h-11 items-center justify-between px-7 text-[13px] font-semibold text-ink">
      <span>{t.replace(/\s?[AP]M/i, "")}</span>
      <span className="flex items-center gap-1 text-[11px]">▂▄▆ ◔</span>
    </div>
  );
}

function Inbox({ threads, onPick }: { threads: ThreadSummary[]; onPick: (id: string) => void }) {
  return (
    <>
      <StatusBar />
      <div className="px-4 pb-2">
        <p className="font-sans text-2xl font-bold text-ink">Messages</p>
      </div>
      <ul className="flex-1 overflow-y-auto">
        {threads.length === 0 && <li className="px-5 py-10 text-center text-sm text-navy/55">No messages yet.</li>}
        {threads.map((t) => (
          <li key={t.threadId}>
            <button
              onClick={() => onPick(t.threadId)}
              className="flex w-full items-center gap-3 border-b border-stone/60 px-4 py-3 text-left hover:bg-white"
            >
              <AvatarStack senders={t.senders} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold text-ink">{t.title}</span>
                  <span className="shrink-0 text-xs text-navy/50">{clock(t.last.timestamp)}</span>
                </span>
                <span className="line-clamp-2 text-sm text-navy/65">{t.last.content.replace(/\n+/g, " ")}</span>
              </span>
              {t.unread > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#0A84FF]" aria-label="unread" />}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function AvatarStack({ senders, size }: { senders: MessageSender[]; size: number }) {
  if (senders.length <= 1) return <Avatar sender={senders[0]} size={size} />;
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span className="absolute left-0 top-0">
        <Avatar sender={senders[0]} size={size * 0.68} />
      </span>
      <span className="absolute bottom-0 right-0 rounded-full ring-2 ring-[#F7F7F8]">
        <Avatar sender={senders[1]} size={size * 0.68} />
      </span>
    </span>
  );
}

function Thread({
  idea,
  thread,
  typing,
  onBack,
  onReply,
  onGo,
}: {
  idea: Idea;
  thread: ThreadSummary;
  typing: boolean;
  onBack: () => void;
  onReply: (text: string) => void;
  onGo: () => void;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [thread.messages.length, typing]);

  const replies = quickReplies(idea, thread.threadId);
  const action = threadAction(idea, thread.threadId);
  const group = thread.senders.length > 1;

  return (
    <>
      <StatusBar />
      {/* header */}
      <div className="flex items-center gap-2 border-b border-stone/70 bg-[#F7F7F8]/95 px-3 pb-2 backdrop-blur">
        <button onClick={onBack} className="rounded-full px-2 py-1 text-2xl leading-none text-[#0A84FF]" aria-label="Back">
          ‹
        </button>
        <div className="flex flex-1 flex-col items-center">
          <AvatarStack senders={thread.senders} size={40} />
          <p className="mt-0.5 text-xs font-semibold text-ink">{thread.title}</p>
        </div>
        <span aria-hidden className="w-8 text-center text-lg text-[#0A84FF]">
          ✆
        </span>
      </div>

      {/* messages */}
      <div ref={scroller} className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-live="polite">
        {thread.messages.map((m, i) => {
          const prev = thread.messages[i - 1];
          const next = thread.messages[i + 1];
          const mine = m.senderType === "you";
          const firstOfRun = !prev || prev.senderId !== m.senderId;
          const lastOfRun = !next || next.senderId !== m.senderId;
          const showTime = !prev || m.timestamp - prev.timestamp > 15 * 60_000;
          const sender = getSender(m.senderId);
          const bubbles = m.content.split(/\n\s*\n/).filter(Boolean);
          return (
            <div key={m.id}>
              {showTime && (
                <p className="py-2 text-center text-[11px] text-navy/45">
                  <span className="font-semibold">Today</span> {clock(m.timestamp)}
                </p>
              )}
              {group && !mine && firstOfRun && <p className="mb-0.5 ml-10 text-[11px] text-navy/50">{m.senderName}</p>}
              {bubbles.map((b, j) => {
                const tail = lastOfRun && j === bubbles.length - 1;
                return (
                  <div key={j} className={`mb-1 flex items-end gap-2 ${mine ? "justify-end" : ""}`}>
                    {!mine && <span className="w-7 shrink-0">{tail && <Avatar sender={sender} size={28} />}</span>}
                    <p
                      className={`max-w-[75%] animate-bubblein whitespace-pre-wrap px-3.5 py-2 text-[15px] leading-snug ${
                        mine ? "rounded-[18px] bg-[#C7E7B9] text-ink" : "rounded-[18px] bg-[#E9E9EB] text-ink"
                      } ${tail ? (mine ? "rounded-br-[5px]" : "rounded-bl-[5px]") : ""}`}
                    >
                      {b}
                    </p>
                  </div>
                );
              })}
              {lastOfRun && !mine && (
                <p className="mb-1 ml-10 text-[10px] text-navy/40">{clock(m.timestamp)}</p>
              )}
            </div>
          );
        })}
        {typing && (
          <div className="flex items-end gap-2" aria-label="Typing">
            <span className="w-7 shrink-0" />
            <span className="flex gap-1 rounded-[18px] bg-[#E9E9EB] px-3.5 py-3">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2 w-2 animate-breathe rounded-full bg-navy/40" style={{ animationDelay: `${i * 0.2}s` }} />
              ))}
            </span>
          </div>
        )}
      </div>

      {/* reply area: a couple of quick answers, or somewhere to go */}
      <div className="border-t border-stone/70 bg-[#F7F7F8] px-3 pb-6 pt-2">
        {replies.length > 0 && (
          <div className="mb-2 flex flex-wrap justify-end gap-1.5">
            {replies.map((r) => (
              <button
                key={r}
                onClick={() => onReply(r)}
                className="rounded-full border border-[#8BC77A] bg-white px-3 py-1.5 text-sm text-ink hover:bg-[#EEF8E9]"
              >
                {r}
              </button>
            ))}
          </div>
        )}
        {action && (
          <Link
            href={`/idea/${idea.id}/talk/${action.personaId}`}
            onClick={onGo}
            className="mb-2 block rounded-full bg-indigo px-4 py-2 text-center text-sm font-medium text-paper hover:bg-indigo-deep"
          >
            {action.label}
          </Link>
        )}
        <div aria-hidden className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-stone/60 text-lg text-navy/50">+</span>
          <span className="flex-1 rounded-full border border-stone bg-white px-3 py-1.5 text-sm text-navy/35">Message</span>
          <span className="text-navy/40">🎙</span>
        </div>
      </div>
    </>
  );
}
