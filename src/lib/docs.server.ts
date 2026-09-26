import { z } from "zod/v4";
import type Anthropic from "@anthropic-ai/sdk";
import { claudeAvailable, completeJSON } from "./ai/claude";
import { KEEP_TEXT_CHARS, offlineDigest, type DocDigest, type DocKind } from "./docs";

/** Pull the text out of a document (images have none: the model looks at them instead). */
export async function extractDocText(buf: Buffer, kind: DocKind): Promise<{ text: string; pages?: number }> {
  if (kind === "text") return { text: buf.toString("utf8") };
  if (kind === "docx") {
    const mammoth = await import("mammoth");
    const r = await mammoth.extractRawText({ buffer: buf });
    return { text: r.value };
  }
  if (kind === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const r = await extractText(pdf, { mergePages: true });
    return { text: r.text, pages: r.totalPages };
  }
  return { text: "" };
}

const DigestSchema = z.object({ summary: z.string(), keyPoints: z.array(z.string()), numbers: z.array(z.string()), relevance: z.string() });

const SYSTEM = `You read one document a founder shared about their idea, in full, and write a compact digest that other analysts will rely on instead of the document.
- summary: 1–2 lines: what this document is and what it's for.
- keyPoints: up to 8 points that matter, in the document's own terms (not generic).
- numbers: up to 6 figures, dates, prices, sizes or percentages, exactly as stated, each with what it refers to.
- relevance: one line on what it means for the idea (supports it, contradicts it, or raises a question).
Plain text, no markdown, no emojis. Never add anything the document doesn't say; if it's unreadable or empty, say so in the summary and leave the lists empty.`;

/** Long documents are read in parallel chunks (each by its own call), then merged, so every page is read. */
const CHUNK = 120_000;
const MAX_CHUNKS = 4;

function merge(parts: DocDigest[]): DocDigest {
  const uniq = (xs: string[], n: number) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))].slice(0, n);
  return {
    summary: parts[0]?.summary ?? "",
    keyPoints: uniq(parts.flatMap((p) => p.keyPoints), 8),
    numbers: uniq(parts.flatMap((p) => p.numbers), 6),
    relevance: parts.map((p) => p.relevance).find(Boolean) ?? "",
  };
}

async function digestCall(content: Anthropic.ContentBlockParam[]): Promise<DocDigest | null> {
  return completeJSON({ system: SYSTEM, messages: [{ role: "user", content }], schema: DigestSchema, maxTokens: 1200, effort: "low", thinking: "off" });
}

/**
 * Read one document and digest it. Text is chunked so all of it is read;
 * scanned PDFs (no text layer) and images go to the model as they are.
 */
export async function readDocument(opts: {
  name: string;
  kind: DocKind;
  mediaType: string;
  buf: Buffer;
  idea: string;
}): Promise<{ text: string; pages?: number; digest: DocDigest; live: boolean }> {
  const { name, kind, buf } = opts;
  const { text, pages } = await extractDocText(buf, kind).catch(() => ({ text: "", pages: undefined }));
  const kept = text.slice(0, KEEP_TEXT_CHARS);
  const fallback = () => ({ text: kept, pages, digest: offlineDigest(name, kind, text), live: false });
  if (!claudeAvailable()) return fallback();

  const header = (extra = "") => ({ type: "text" as const, text: `Document: "${name}"${pages ? ` (${pages} pages)` : ""}${extra}\nThe idea it relates to: ${opts.idea || "(not described yet)"}` });
  try {
    let digest: DocDigest | null = null;
    if (kind === "image") {
      const media = (/^image\/(png|jpeg|webp|gif)$/.test(opts.mediaType) ? opts.mediaType : "image/png") as "image/png" | "image/jpeg" | "image/webp" | "image/gif";
      digest = await digestCall([header(), { type: "image", source: { type: "base64", media_type: media, data: buf.toString("base64") } }]);
    } else if (kind === "pdf" && text.replace(/\s/g, "").length < 200) {
      // No text layer (a scan, or slides as images): let the model read the pages.
      digest = await digestCall([header(), { type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } }]);
    } else {
      const chunks = Array.from({ length: Math.min(MAX_CHUNKS, Math.ceil(text.length / CHUNK)) }, (_, i) => text.slice(i * CHUNK, (i + 1) * CHUNK));
      const parts = await Promise.all(
        chunks.map((c, i) => digestCall([header(chunks.length > 1 ? ` — part ${i + 1} of ${chunks.length}` : ""), { type: "text", text: c }])),
      );
      const ok = parts.filter((p): p is DocDigest => Boolean(p));
      digest = ok.length ? merge(ok) : null;
    }
    if (!digest) return fallback();
    return { text: kept, pages, digest, live: true };
  } catch {
    return fallback();
  }
}
