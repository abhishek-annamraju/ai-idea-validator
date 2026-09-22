import { getPersona, UNIVERSAL_RULES } from "../personas";
import { uid, now } from "../id";
import type { ChatMessage, InvestigationResult } from "../types";
import type { ConverseRequest, ConverseResponse, IdeaSnapshot } from "./contract";
import { runFallback } from "./fallback";

/**
 * Live persona reasoning via the Claude Messages API. Only invoked when
 * ANTHROPIC_API_KEY is set. Every path degrades to the deterministic, honest
 * fallback on any error, empty output, or parse failure — the app never breaks
 * and never fabricates because a network call failed.
 */

const API = "https://api.anthropic.com/v1/messages";

function model(): string {
  return process.env.ANTHROPIC_MODEL || "claude-sonnet-5";
}

function ideaContext(idea: IdeaSnapshot): string {
  return [
    `MODE: ${idea.mode} (${idea.mode === "hobby" ? "lightweight, encouraging, faster" : "rigorous, evidence-heavy, deep"})`,
    `IDEA: ${idea.headline}`,
    idea.understanding && `UNDERSTANDING: ${idea.understanding}`,
    idea.problem && `PROBLEM (as user framed it): ${idea.problem}`,
    idea.solution && `PROPOSED SOLUTION: ${idea.solution}`,
    idea.users && `POSSIBLE USERS: ${idea.users}`,
    idea.domain && `DOMAIN: ${idea.domain}`,
    idea.openAssumptions.length && `OPEN ASSUMPTIONS: ${idea.openAssumptions.join("; ")}`,
    idea.openUnknowns.length && `OPEN UNKNOWNS: ${idea.openUnknowns.join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function systemFor(personaId: string, idea: IdeaSnapshot): string {
  const p = getPersona(personaId)!;
  return [
    `You are "${p.name}" — ${p.role}. Tone: ${p.tone}.`,
    p.systemPrompt,
    p.simulated
      ? "You are explicitly a SIMULATED perspective, not a real customer. Never let the user mistake this for real validation."
      : "",
    p.research
      ? "You care about evidence. If you cannot verify an external fact from a real source in this turn, mark it clearly as UNKNOWN. Never invent sources, numbers or competitors."
      : "",
    UNIVERSAL_RULES,
    "\nHere is the idea under investigation:\n" + ideaContext(idea),
    "\nKeep replies to 2–5 short sentences. Sound like a real person mid-conversation, not an assistant.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function callClaude(system: string, messages: { role: "user" | "assistant"; content: string }[], maxTokens = 400): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(API, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: model(),
        max_tokens: maxTokens,
        system,
        messages,
      }),
      // Never hang the request forever.
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      content?: { type: string; text?: string }[];
    };
    const text = (data.content || [])
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text)
      .join("\n")
      .trim();
    return text || null;
  } catch {
    return null;
  }
}

function toApiMessages(messages: ChatMessage[]): { role: "user" | "assistant"; content: string }[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.content });
    else if (m.role === "persona") out.push({ role: "assistant", content: m.content });
  }
  // API requires the first message to be from the user.
  if (out.length === 0 || out[0].role !== "user") {
    out.unshift({ role: "user", content: "(Let's begin.)" });
  }
  return out;
}

function personaMsg(content: string): ChatMessage {
  return { id: uid("m"), role: "persona", content, createdAt: now() };
}

export async function runLive(req: ConverseRequest): Promise<ConverseResponse> {
  const persona = getPersona(req.personaId);
  if (!persona) return runFallback(req);
  const system = systemFor(req.personaId, req.idea);

  if (req.action === "open") {
    const text = await callClaude(system, [
      { role: "user", content: "Open the conversation. Greet me naturally in character and ask the one question that matters most right now. If you're a simulated or research persona, state that honestly in one short clause." },
    ]);
    if (!text) return runFallback(req);
    return { messages: [personaMsg(text)], live: true, researched: false };
  }

  if (req.action === "reply") {
    const text = await callClaude(system, toApiMessages(req.messages));
    if (!text) return runFallback(req);
    return { messages: [personaMsg(text)], live: true, researched: false };
  }

  // conclude → ask for structured JSON, fall back on any problem.
  const result = await concludeLive(req, system);
  if (!result) return runFallback(req);
  return { result, live: true, researched: false };
}

const CONCLUDE_INSTRUCTION = `The conversation is wrapping up. Reflect honestly on what changed. Respond with ONLY a JSON object (no prose, no code fences) of this exact shape:
{
  "before": "one sentence: the belief before this conversation",
  "after": "one sentence: the refined belief now (never overclaim; do not pretend anything was proven)",
  "changes": ["short bullet", "short bullet"],
  "newAssumptions": ["assumptions surfaced"],
  "newUnknowns": ["questions still open"],
  "resolvedUnknowns": ["questions this conversation genuinely settled — usually empty"],
  "newRisks": [{"statement": "...", "severity": "low|medium|high"}],
  "newEvidence": [{"statement":"...","provenance":"user_statement|ai_inference|assumption|simulated|unknown","polarity":"supporting|contradictory|neutral","dimension":"problem_severity|user_need|willingness_to_pay|competition|differentiation|technical_feasibility|economics|market_opportunity|regulatory_risk|evidence_quality"}],
  "dimensionUpdates": [{"dimension":"<one of the dimension keys>","state":"strong|some|weak|contradictory|unknown","note":"why"}]
}
Rules: never use provenance "fact" or "source" unless you cite a real source in the statement. Simulated personas must use "simulated". If you did no live research, external claims stay "unknown". Keep it honest and modest.`;

async function concludeLive(req: ConverseRequest, system: string): Promise<InvestigationResult | null> {
  const transcript = req.messages
    .map((m) => `${m.role === "user" ? "USER" : "YOU"}: ${m.content}`)
    .join("\n");
  const text = await callClaude(
    system,
    [{ role: "user", content: `${CONCLUDE_INSTRUCTION}\n\nTranscript so far:\n${transcript}` }],
    900,
  );
  if (!text) return null;
  const json = extractJson(text);
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    return normalizeResult(parsed);
  } catch {
    return null;
  }
}

function extractJson(text: string): string | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return text.slice(start, end + 1);
}

const VALID_DIMS = new Set([
  "problem_severity",
  "user_need",
  "willingness_to_pay",
  "competition",
  "differentiation",
  "technical_feasibility",
  "economics",
  "market_opportunity",
  "regulatory_risk",
  "evidence_quality",
]);

function normalizeResult(p: any): InvestigationResult {
  const arr = (x: any): any[] => (Array.isArray(x) ? x : []);
  return {
    before: String(p.before || ""),
    after: String(p.after || ""),
    changes: arr(p.changes).map(String).slice(0, 6),
    newAssumptions: arr(p.newAssumptions).map(String).slice(0, 6),
    newUnknowns: arr(p.newUnknowns).map(String).slice(0, 6),
    resolvedUnknowns: arr(p.resolvedUnknowns).map(String).slice(0, 6),
    newRisks: arr(p.newRisks)
      .map((r: any) => ({
        statement: String(r?.statement || ""),
        severity: (["low", "medium", "high"].includes(r?.severity) ? r.severity : "medium") as "low" | "medium" | "high",
      }))
      .filter((r) => r.statement)
      .slice(0, 5),
    newEvidence: arr(p.newEvidence)
      .map((e: any) => ({
        id: uid("ev"),
        statement: String(e?.statement || ""),
        provenance: ["fact", "source", "user_statement", "ai_inference", "assumption", "simulated", "unknown"].includes(e?.provenance)
          ? e.provenance
          : "ai_inference",
        polarity: ["supporting", "contradictory", "neutral"].includes(e?.polarity) ? e.polarity : "neutral",
        dimension: VALID_DIMS.has(e?.dimension) ? e.dimension : undefined,
        createdAt: now(),
      }))
      .filter((e: any) => e.statement)
      .slice(0, 6),
    dimensionUpdates: arr(p.dimensionUpdates)
      .filter((d: any) => VALID_DIMS.has(d?.dimension) && ["strong", "some", "weak", "contradictory", "unknown"].includes(d?.state))
      .map((d: any) => ({ dimension: d.dimension, state: d.state, note: d.note ? String(d.note) : undefined }))
      .slice(0, 6),
    sources: [],
  };
}
