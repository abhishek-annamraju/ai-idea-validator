"use client";

import type { ConverseRequest, ConverseResponse, IdeaSnapshot } from "./conversation/contract";
import type { CustomerTrio, IdeaStructure, Mode, SmePerspective, Source } from "./types";
import { redactPii } from "./pii";
import { composeCard, type Card, type InvestigatorSpec } from "./investigators";
import { usageHeaders, type UsageTag } from "./usageTags";

/** Client-side API helpers. User text is redacted here as a first line of PII defence. */

export async function converse(req: ConverseRequest, tag?: UsageTag): Promise<ConverseResponse> {
  // Redact user-authored message text before it leaves the device.
  const messages = req.messages.map((m) =>
    m.role === "user" ? { ...m, content: redactPii(m.content).redacted } : m,
  );
  const idea = { ...req.idea, pitch: redactPii(req.idea.pitch ?? "").redacted };
  const res = await fetch("/api/converse", {
    method: "POST",
    headers: { "content-type": "application/json", ...usageHeaders(tag) },
    body: JSON.stringify({ ...req, idea, messages }),
    // The server answers within ~90s (live or offline); past that, stop waiting so the chat never hangs.
    signal: AbortSignal.timeout(100_000),
  });
  if (!res.ok) throw new Error(`converse failed: ${res.status}`);
  return (await res.json()) as ConverseResponse;
}

/** Who the SME should be for this idea (whose lived experience would change it most). */
export async function pickSme(idea: IdeaSnapshot, tag?: UsageTag): Promise<SmePerspective | null> {
  try {
    const res = await fetch("/api/sme", {
      method: "POST",
      headers: { "content-type": "application/json", ...usageHeaders(tag) },
      body: JSON.stringify({ idea: { ...idea, pitch: redactPii(idea.pitch ?? "").redacted } }),
    });
    return res.ok ? (((await res.json()) as { sme?: SmePerspective }).sme ?? null) : null;
  } catch {
    return null;
  }
}

/** Who Mira, Asha and Rohan are for this idea (live when possible). */
export async function pickCustomers(idea: IdeaSnapshot, tag?: UsageTag): Promise<CustomerTrio | null> {
  try {
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "content-type": "application/json", ...usageHeaders(tag) },
      body: JSON.stringify({ idea: { ...idea, pitch: redactPii(idea.pitch ?? "").redacted } }),
    });
    return res.ok ? (((await res.json()) as { customers?: CustomerTrio }).customers ?? null) : null;
  } catch {
    return null;
  }
}

export interface StructureResponse {
  structure: IdeaStructure;
  assumptions: string[];
  unknowns: string[];
  live: boolean;
  notices?: string[];
}

/** Ask the AI to structure a raw idea (on "Start", never eagerly). */
export async function structureIdeaRemote(
  rawInput: string,
  mode: Mode,
  documents?: string,
): Promise<StructureResponse> {
  const safe = redactPii(rawInput).redacted;
  const res = await fetch("/api/structure", {
    method: "POST",
    headers: { "content-type": "application/json", ...usageHeaders() },
    body: JSON.stringify({ rawInput: safe, mode, documents: documents || undefined }),
  });
  if (!res.ok) throw new Error(`structure failed: ${res.status}`);
  return (await res.json()) as StructureResponse;
}

/** Ask Nex to phrase the next-step nudge (falls back to `reason` server-side). */
export async function nexSuggest(req: {
  headline: string;
  pitch: string;
  next: { name: string; role: string };
  uncertainty: string;
  reason: string;
  conversations: number;
  lastAfter?: string;
}): Promise<{ text: string; emotion?: string; live: boolean }> {
  const res = await fetch("/api/nex", {
    method: "POST",
    headers: { "content-type": "application/json", ...usageHeaders() },
    body: JSON.stringify({
      ...req,
      pitch: redactPii(req.pitch).redacted,
      lastAfter: req.lastAfter ? redactPii(req.lastAfter).redacted : undefined,
    }),
  });
  if (!res.ok) throw new Error(`nex failed: ${res.status}`);
  return (await res.json()) as { text: string; live: boolean };
}

/** Ask for the next texts on the Observatory phone (falls back to short generic texts server-side). */
export async function generateMessages(req: {
  trigger: import("./types").MessageTrigger;
  senderIds: string[];
  idea: { mode: string; headline: string; pitch: string; understanding: string; openQuestions: string[]; openAssumptions: string[] };
  lastConversation?: { with: string; before: string; after: string; changes: string[] };
  ongoing?: { with: string; youSaid: string[] };
  reason?: string;
  thread: { from: string; content: string }[];
  localHour: number;
  localTime: string;
}): Promise<{ messages: { senderId: string; message: string; tone: string; purpose: string }[]; live: boolean }> {
  const r = (t: string) => redactPii(t).redacted;
  const res = await fetch("/api/messages", {
    method: "POST",
    headers: { "content-type": "application/json", ...usageHeaders() },
    body: JSON.stringify({
      ...req,
      idea: { ...req.idea, pitch: r(req.idea.pitch) },
      lastConversation: req.lastConversation && {
        ...req.lastConversation,
        before: r(req.lastConversation.before),
        after: r(req.lastConversation.after),
        changes: req.lastConversation.changes.map(r),
      },
      ongoing: req.ongoing && { ...req.ongoing, youSaid: req.ongoing.youSaid.map(r) },
      thread: req.thread.map((m) => ({ ...m, content: r(m.content) })),
    }),
  });
  if (!res.ok) throw new Error(`messages failed: ${res.status}`);
  return (await res.json()) as Awaited<ReturnType<typeof generateMessages>>;
}

export interface ResearchResponse {
  available: boolean;
  query: string;
  summary: string;
  sources: Source[];
  notice?: string;
}

export async function research(query: string, depth: "quick" | "deep"): Promise<ResearchResponse> {
  const safe = redactPii(query).redacted;
  const res = await fetch("/api/research", {
    method: "POST",
    headers: { "content-type": "application/json", ...usageHeaders() },
    body: JSON.stringify({ query: safe, depth }),
  });
  if (!res.ok) throw new Error(`research failed: ${res.status}`);
  return (await res.json()) as ResearchResponse;
}

/** Is OpenAI speech-to-text configured on the server? Asked once per page load. */
let transcribeCheck: Promise<boolean> | null = null;
export function transcriptionAvailable(): Promise<boolean> {
  transcribeCheck ??= fetch("/api/transcribe")
    .then((r) => (r.ok ? r.json() : { available: false }))
    .then((d: { available?: boolean }) => Boolean(d.available))
    .catch(() => false);
  return transcribeCheck;
}

/** Speech → text via the server (gpt-transcribe). The audio is not stored anywhere. */
export async function transcribe(audio: Blob): Promise<{ text: string; available: boolean }> {
  const form = new FormData();
  form.append("audio", audio, "speech");
  const res = await fetch("/api/transcribe", { method: "POST", body: form, headers: usageHeaders() });
  if (res.status === 503) return { text: "", available: false };
  if (!res.ok) throw new Error(`transcribe failed: ${res.status}`);
  const data = (await res.json()) as { text?: string };
  return { text: data.text ?? "", available: true };
}

/** The forge: your choices → a character card (composed locally if the server can't be reached). */
export async function forgeInvestigator(spec: InvestigatorSpec): Promise<{ card: Card; live: boolean }> {
  try {
    const res = await fetch("/api/investigators/forge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ investigator: spec }),
    });
    if (res.ok) {
      const data = (await res.json()) as { card?: Card; live?: boolean };
      if (data.card) return { card: data.card, live: Boolean(data.live) };
    }
  } catch {
    /* offline: compose it here */
  }
  return { card: composeCard(spec), live: false };
}

/** One part of "Everything in 5 mins", written by its agent (null when offline: the derived one stands). */
export async function modelIdeaPart(input: import("./ideaModel").ModelInput, part: import("./ideaModel").Part, tag?: UsageTag): Promise<unknown | null> {
  const res = await fetch("/api/ideas/model", {
    method: "POST",
    headers: { "content-type": "application/json", ...usageHeaders(tag) },
    body: JSON.stringify({ input, part }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { live?: boolean; model?: unknown };
  return data.live && data.model ? data.model : null;
}
