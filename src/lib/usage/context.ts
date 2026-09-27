import { AsyncLocalStorage } from "node:async_hooks";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, authSecret, verifySession } from "../auth/token";

/**
 * Who and what a model call is for, carried through a request so every Claude
 * or OpenAI response can be counted against it: the user and their login
 * session (from the session cookie), the idea / conversation or research
 * session / persona (from the x-ei-* headers the app sends), and the agent that
 * made the call (set by the route, refined by the code that makes the call).
 */

export interface UsageContext {
  userId?: number;
  username?: string;
  /** The login session. */
  loginSession?: string;
  ideaId?: string;
  ideaTitle?: string;
  /** A conversation or a research session. */
  sessionId?: string;
  /** Who the user was talking to (persona id, e.g. "buddies", "mentor", "researcher"). */
  persona?: string;
  /** What made the call, e.g. "conversation", "research:search". */
  agent: string;
  /** The individual voice, when there is one (e.g. "naya", "aarini", "vera"). */
  speaker?: string;
}

const als = new AsyncLocalStorage<UsageContext>();

const id = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return /^[A-Za-z0-9_.:-]{1,80}$/.test(t) ? t : undefined;
};

function title(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  try {
    const t = decodeURIComponent(v).replace(/\s+/g, " ").trim();
    return t ? t.slice(0, 100) : undefined;
  } catch {
    return undefined;
  }
}

export async function contextFrom(req: NextRequest, agent: string, extra: Partial<UsageContext> = {}): Promise<UsageContext> {
  const secret = authSecret();
  const claims = secret ? await verifySession(req.cookies.get(SESSION_COOKIE)?.value, secret) : null;
  const h = req.headers;
  return {
    userId: claims?.uid,
    username: claims?.u,
    loginSession: claims?.sid,
    ideaId: id(h.get("x-ei-idea")),
    ideaTitle: title(h.get("x-ei-idea-title")),
    sessionId: id(h.get("x-ei-session")),
    persona: id(h.get("x-ei-persona")),
    agent,
    ...extra,
  };
}

/**
 * Run a route's work with its usage context. Once a person's trial is used up
 * (see limit.ts), the work doesn't run: they get the "trial reached" answer.
 */
export async function withUsage<T>(req: NextRequest, agent: string, fn: () => Promise<T>, extra: Partial<UsageContext> = {}): Promise<T> {
  const ctx = await contextFrom(req, agent, extra);
  const { trialUsedUp, trialResponse } = await import("./limit");
  if (await trialUsedUp(ctx)) return trialResponse() as unknown as T;
  return als.run(ctx, fn);
}

/** Run part of the work as a more specific agent (e.g. the search worker), inheriting the rest. */
export function asAgent<T>(patch: Partial<UsageContext>, fn: () => Promise<T>): Promise<T> {
  const base = als.getStore() ?? { agent: "unknown" };
  return als.run({ ...base, ...patch }, fn);
}

/** Fill in what the route learns from the request body (e.g. the persona, the research action). */
export function tagUsage(patch: Partial<UsageContext>): void {
  const store = als.getStore();
  if (store) Object.assign(store, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
}

export function currentUsageContext(): UsageContext | undefined {
  return als.getStore();
}
