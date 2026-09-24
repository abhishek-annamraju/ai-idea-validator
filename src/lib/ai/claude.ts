import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod/v4";
import { recordClaude } from "../usage/record";

/**
 * Thin server-side wrapper around the official Anthropic SDK.
 *
 * Every helper returns `null` on any failure — no key, API error, refusal, empty
 * or unparseable output — so callers can fall back to the honest local engine
 * and the app never breaks because a network call did. Prompts and user text
 * are never logged (PII); only the error class/status is.
 */

type Effort = "low" | "medium" | "high";

let client: Anthropic | null = null;

export function claudeAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function claude(): Anthropic | null {
  if (!claudeAvailable()) return null;
  client ??= new Anthropic({ timeout: 45_000, maxRetries: 1 });
  return client;
}

/**
 * Four models, each set in the environment: an everyday one for small jobs
 * (idea capture, Nex, phone texts, the "what changed" summary), one for the
 * chats (buddies, Remy, the triplets), one for the triplets' web searches, and
 * one for their background research write-up (turning sources into findings).
 */
export function claudeModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || "claude-haiku-4-5";
}

/** The chats: your buddies, Remy, and talking with the research triplets. */
export function conversationModel(): string {
  return process.env.ANTHROPIC_CONVERSATION_MODEL?.trim() || "claude-haiku-4-5";
}

/** The triplets' background research write-up: turning what the searches found into findings (where judgement matters). */
export function researchModel(): string {
  return process.env.ANTHROPIC_RESEARCH_MODEL?.trim() || "claude-sonnet-5";
}

/** The triplets' web searches: gathering cited notes (the write-up, on the research model, does the judging). */
export function searchModel(): string {
  return process.env.ANTHROPIC_SEARCH_MODEL?.trim() || "claude-haiku-4-5";
}

/**
 * Thinking off, on models that accept `{ type: "disabled" }`. Haiku 4.5 doesn't
 * think unless asked; the newest Opus/Fable models reject "disabled", so they
 * keep their default.
 */
export function thinkingParam(model: string, thinking: "off" | undefined): { thinking?: { type: "disabled" } } {
  return thinking === "off" && /(sonnet-5|sonnet-4-6|opus-4-[78])/.test(model) ? { thinking: { type: "disabled" } } : {};
}

/** Models that take `output_config.effort` (Haiku 4.5 rejects it). */
export function supportsEffort(model: string): boolean {
  return /(opus-4-[5-9]|opus-5|sonnet-4-6|sonnet-5|fable|mythos)/.test(model);
}

/** System prompt as a cacheable block: it's stable for a whole conversation. */
function systemBlocks(system: string): Anthropic.TextBlockParam[] {
  return [{ type: "text", text: system, cache_control: { type: "ephemeral" } }];
}

function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

function logFailure(where: string, err: unknown) {
  if (err instanceof Anthropic.APIError) {
    console.warn(`[claude] ${where} failed: ${err.status ?? "?"} ${err.name}`);
  } else {
    // e.g. "Failed to parse structured output: …" when the reply was cut off. Only the first
    // bit of the message, so no model output or user text spills into the logs.
    const msg = String((err as Error)?.message ?? "").slice(0, 80);
    console.warn(`[claude] ${where} failed: ${(err as Error)?.name ?? "unknown error"}${msg ? ` (${msg})` : ""}`);
  }
}

/** Is this a 400 we might avoid by dropping optional parameters (effort/format)? */
function isRequestShapeError(err: unknown): boolean {
  return err instanceof Anthropic.BadRequestError;
}

export async function completeText(opts: {
  system: string;
  messages: Anthropic.MessageParam[];
  maxTokens?: number;
  effort?: Effort;
  /** Defaults to the everyday model. */
  model?: string;
  /** "off": skip the model's thinking where that's allowed (chats that don't need it; thinking is billed as output). */
  thinking?: "off";
}): Promise<string | null> {
  const c = claude();
  if (!c) return null;
  const base = {
    model: opts.model ?? claudeModel(),
    max_tokens: opts.maxTokens ?? 1200,
    system: systemBlocks(opts.system),
    messages: opts.messages,
    ...thinkingParam(opts.model ?? claudeModel(), opts.thinking),
  };
  try {
    const res = await c.messages.create({
      ...base,
      ...(opts.effort && supportsEffort(base.model) ? { output_config: { effort: opts.effort } } : {}),
    });
    await recordClaude(res, base.model);
    if (res.stop_reason === "refusal") return null;
    return textOf(res) || null;
  } catch (err) {
    if (opts.effort && isRequestShapeError(err)) {
      // The configured model may not support `effort` — retry plainly once.
      try {
        const res = await c.messages.create(base);
        await recordClaude(res, base.model);
        if (res.stop_reason === "refusal") return null;
        return textOf(res) || null;
      } catch (err2) {
        logFailure("completeText(retry)", err2);
        return null;
      }
    }
    logFailure("completeText", err);
    return null;
  }
}

/**
 * Structured output validated against a Zod schema (`messages.parse`). If the
 * configured model rejects structured outputs, retries once with a plain call
 * and validates JSON extracted from the text against the same schema.
 */
export async function completeJSON<T>(opts: {
  system: string;
  messages: Anthropic.MessageParam[];
  schema: z.ZodType<T>;
  maxTokens?: number;
  effort?: Effort;
  /** Defaults to the everyday model. */
  model?: string;
  /** "off": skip the model's thinking where that's allowed (chats that don't need it; thinking is billed as output). */
  thinking?: "off";
}): Promise<T | null> {
  const c = claude();
  if (!c) return null;
  const base = {
    model: opts.model ?? claudeModel(),
    max_tokens: opts.maxTokens ?? 2000,
    system: systemBlocks(opts.system),
    messages: opts.messages,
    ...thinkingParam(opts.model ?? claudeModel(), opts.thinking),
  };
  try {
    const res = await c.messages.parse({
      ...base,
      output_config: {
        format: zodOutputFormat(opts.schema),
        ...(opts.effort && supportsEffort(base.model) ? { effort: opts.effort } : {}),
      },
    });
    await recordClaude(res, base.model);
    if (res.stop_reason === "refusal") return null;
    return (res.parsed_output as T | null) ?? null;
  } catch (err) {
    if (!isRequestShapeError(err)) {
      logFailure("completeJSON", err);
      return null;
    }
  }
  // Fallback path: ask for JSON in the prompt and validate it ourselves.
  try {
    const res = await c.messages.create({
      ...base,
      system: systemBlocks(
        `${opts.system}\n\nRespond with ONLY a single JSON object — no prose, no code fences.`,
      ),
    });
    await recordClaude(res, base.model);
    if (res.stop_reason === "refusal") return null;
    const text = textOf(res);
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    const parsed = opts.schema.safeParse(JSON.parse(text.slice(start, end + 1)));
    return parsed.success ? parsed.data : null;
  } catch (err) {
    logFailure("completeJSON(retry)", err);
    return null;
  }
}
