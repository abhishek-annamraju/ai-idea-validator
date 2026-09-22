"use client";

import type { ConverseRequest, ConverseResponse } from "./conversation/contract";
import type { IdeaStructure, Mode, Source } from "./types";
import { redactPii } from "./pii";

/** Client-side API helpers. User text is redacted here as a first line of PII defence. */

export async function converse(req: ConverseRequest): Promise<ConverseResponse> {
  // Redact user-authored message text before it leaves the device.
  const messages = req.messages.map((m) =>
    m.role === "user" ? { ...m, content: redactPii(m.content).redacted } : m,
  );
  const res = await fetch("/api/converse", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...req, messages }),
  });
  if (!res.ok) throw new Error(`converse failed: ${res.status}`);
  return (await res.json()) as ConverseResponse;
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
): Promise<StructureResponse> {
  const safe = redactPii(rawInput).redacted;
  const res = await fetch("/api/structure", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rawInput: safe, mode }),
  });
  if (!res.ok) throw new Error(`structure failed: ${res.status}`);
  return (await res.json()) as StructureResponse;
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
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: safe, depth }),
  });
  if (!res.ok) throw new Error(`research failed: ${res.status}`);
  return (await res.json()) as ResearchResponse;
}
