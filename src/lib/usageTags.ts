import { redactPii } from "./pii";

/**
 * Tags each API call with what it's for (idea, conversation or research
 * session, persona) so token usage can be counted per idea / session / person
 * on /admin. Pages set the current tag; a call can pass its own (the
 * background research runner does, since it works on ideas other than the one
 * on screen). Only ids and the idea's headline (PII-redacted) are sent.
 */

export interface UsageTag {
  ideaId?: string;
  ideaTitle?: string;
  sessionId?: string;
  persona?: string;
}

let current: UsageTag = {};

export function setUsageTag(tag: UsageTag) {
  current = tag;
}

const ID = /^[A-Za-z0-9_.:-]{1,80}$/;

function fromPath(): UsageTag {
  if (typeof location === "undefined") return {};
  const m = location.pathname.match(/^\/idea\/([^/]+)(?:\/talk\/([^/]+))?/);
  return m ? { ideaId: decodeURIComponent(m[1]), persona: m[2] ? decodeURIComponent(m[2]) : undefined } : {};
}

export function usageHeaders(tag: UsageTag = {}): Record<string, string> {
  const page = fromPath();
  // The page's own tag only applies to the idea on screen.
  const onScreen = !current.ideaId || !page.ideaId || current.ideaId === page.ideaId ? current : {};
  // A malformed value never overrides a good one.
  const valid = (t: UsageTag): UsageTag =>
    Object.fromEntries(Object.entries(t).filter(([k, v]) => v && (k === "ideaTitle" || ID.test(v)))) as UsageTag;
  const t: UsageTag = { ...valid(page), ...valid(onScreen), ...valid(tag) };
  const h: Record<string, string> = {};
  if (t.ideaId && ID.test(t.ideaId)) h["x-ei-idea"] = t.ideaId;
  if (t.sessionId && ID.test(t.sessionId)) h["x-ei-session"] = t.sessionId;
  if (t.persona && ID.test(t.persona)) h["x-ei-persona"] = t.persona;
  if (t.ideaTitle) h["x-ei-idea-title"] = encodeURIComponent(redactPii(t.ideaTitle).redacted.replace(/\s+/g, " ").trim().slice(0, 100));
  return h;
}
