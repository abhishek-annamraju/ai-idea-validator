"use client";

import { useEffect } from "react";
import { useIdeaStore } from "@/lib/store";
import { getSender, makeMessage } from "@/lib/messages";
import { markMissionRunning, nextMission, ingestMission, resumeInterrupted, failMission } from "@/lib/research/director";
import { runMission } from "@/lib/research/client";
import { notificationFor } from "@/lib/research/notify";

/**
 * The research team works in the background, wherever you are in the app. This
 * lives in the root layout: it picks up any session that's researching, works
 * through its missions one at a time (each an independent server call), folds
 * the results into the store (so every screen updates live), and texts you when
 * something material turns up. Close the app and it picks up where it left off
 * next time; a lease keeps two tabs from doing the same work.
 */

const TAB = Math.random().toString(36).slice(2);
const LEASE_KEY = "ei-research-lease-v1";
/** Short, and renewed while working, so a closed tab never blocks the next one for long. */
const LEASE_MS = 40_000;
const inflight = new Set<string>();
const held = new Set<string>();

function holdLease(sessionId: string): boolean {
  try {
    const raw = localStorage.getItem(LEASE_KEY);
    const lease = raw ? (JSON.parse(raw) as Record<string, { tab: string; until: number }>) : {};
    const mine = lease[sessionId];
    if (mine && mine.tab !== TAB && mine.until > Date.now()) return false;
    lease[sessionId] = { tab: TAB, until: Date.now() + LEASE_MS };
    localStorage.setItem(LEASE_KEY, JSON.stringify(lease));
    held.add(sessionId);
    return true;
  } catch {
    return true; // storage blocked: just run
  }
}

function releaseLease(sessionId: string) {
  held.delete(sessionId);
  try {
    const raw = localStorage.getItem(LEASE_KEY);
    if (!raw) return;
    const lease = JSON.parse(raw) as Record<string, { tab: string; until: number }>;
    if (lease[sessionId]?.tab === TAB) delete lease[sessionId];
    localStorage.setItem(LEASE_KEY, JSON.stringify(lease));
  } catch {
    /* ignore */
  }
}

async function work(ideaId: string, sessionId: string) {
  const key = `${ideaId}:${sessionId}`;
  if (inflight.has(key)) return;
  inflight.add(key);
  const store = useIdeaStore.getState;
  try {
    for (;;) {
      const session = store().ideas[ideaId]?.research?.find((r) => r.id === sessionId);
      const m = session && nextMission(session);
      if (!session || !m) break;
      if (!holdLease(sessionId)) {
        // Another tab is on it; check back in case that tab goes away.
        setTimeout(kick, LEASE_MS / 2);
        break;
      }
      store().updateResearch(ideaId, sessionId, (s) => markMissionRunning(s, m.id));
      const started = store().ideas[ideaId]?.research?.find((r) => r.id === sessionId);
      if (!started) break;
      let failed = false;
      const output = await runMission(started, m).catch(() => {
        failed = true;
        return null;
      });
      // Fold into whatever the session looks like *now* (you may have asked for more meanwhile).
      const before = store().ideas[ideaId]?.research?.find((r) => r.id === sessionId);
      if (!before) break;
      store().updateResearch(ideaId, sessionId, (s) =>
        failed || !output ? failMission(s, m.id, "This part of the research couldn't be completed.") : ingestMission(s, m.id, output),
      );
      const after = store().ideas[ideaId]?.research?.find((r) => r.id === sessionId);
      const note = after && notificationFor(before, after);
      const sender = note && getSender(note.senderId);
      const idea = store().ideas[ideaId];
      if (note && sender && idea) {
        store().addMessages(ideaId, [
          makeMessage(idea, "researcher", sender, note.content, { trigger: "research_update", live: false, link: note.link }),
        ]);
      }
    }
  } finally {
    inflight.delete(key);
    releaseLease(sessionId);
  }
}

function kick() {
  const { ideas } = useIdeaStore.getState();
  for (const idea of Object.values(ideas)) {
    for (const s of idea.research ?? []) {
      if (s.status === "researching" && s.missions.some((m) => m.status === "pending")) void work(idea.id, s.id);
    }
  }
}

export function ResearchRunner() {
  useEffect(() => {
    const start = () => {
      // A mission that was mid-flight when the app closed goes back in the queue.
      const { ideas, updateResearch } = useIdeaStore.getState();
      for (const idea of Object.values(ideas)) {
        for (const s of idea.research ?? []) {
          if (s.missions.some((m) => m.status === "running")) updateResearch(idea.id, s.id, resumeInterrupted);
        }
      }
      kick();
    };
    const unsubHydrate = useIdeaStore.persist.onFinishHydration(start);
    // Keep our leases fresh while we work; hand them back when the page goes away.
    const heartbeat = setInterval(() => {
      for (const id of held) holdLease(id);
    }, LEASE_MS / 3);
    const leave = () => {
      for (const id of [...held]) releaseLease(id);
    };
    window.addEventListener("pagehide", leave);
    if (useIdeaStore.persist.hasHydrated()) start();
    // New work (a new session, your request, a rabbit hole) starts right away.
    const unsub = useIdeaStore.subscribe(() => kick());
    return () => {
      unsub();
      unsubHydrate();
      clearInterval(heartbeat);
      window.removeEventListener("pagehide", leave);
    };
  }, []);
  return null;
}
