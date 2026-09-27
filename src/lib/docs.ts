/**
 * Documents you attach to an idea (on the idea page or in any chat). Each one
 * is read once, fully, by its own small agent, which writes a compact digest;
 * every perspective then works from all the digests. Shared by every chat
 * about the idea: 10 per idea, up to 3 with any one message.
 */

export const MAX_DOCS_PER_IDEA = 10;
export const MAX_DOCS_PER_MESSAGE = 3;
/** Vercel's request limit is 4.5 MB; leave room for the form. */
export const MAX_DOC_BYTES = 4 * 1024 * 1024;
/** How much of a document's text is kept with the idea (the digest covers all of it). */
export const KEEP_TEXT_CHARS = 20_000;

export type DocKind = "pdf" | "docx" | "text" | "image";

export interface DocDigest {
  /** One or two lines: what this document is, and why it matters to the idea. */
  summary: string;
  /** The points that matter, in the document's own terms. */
  keyPoints: string[];
  /** Figures, dates, prices, sizes: exactly as stated. */
  numbers: string[];
  /** What it says that bears on the idea (supports, contradicts, or raises a question). */
  relevance: string;
}

export interface IdeaDocument {
  id: string;
  name: string;
  kind: DocKind;
  size: number;
  status: "reading" | "ready" | "failed";
  /** A start of the text, kept for quoting (the digest was written from all of it). */
  text?: string;
  pages?: number;
  digest?: DocDigest;
  /** Read by the model (true) or only extracted (false: offline). */
  live?: boolean;
  error?: string;
  /** Where it was attached: "idea" (the idea page), "existing" (a growth idea's what-exists-today), or the persona's chat. */
  via: string;
  addedAt: number;
}

/** A chip on a message: which documents came with it. */
export interface Attachment {
  id: string;
  name: string;
  kind: DocKind;
}

export const ACCEPT = ".pdf,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.png,.jpg,.jpeg,.webp,.gif,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv,image/png,image/jpeg,image/webp,image/gif";

const EXT: Record<string, DocKind> = {
  pdf: "pdf",
  docx: "docx",
  txt: "text",
  md: "text",
  markdown: "text",
  csv: "text",
  tsv: "text",
  json: "text",
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
};

/** What kind of document this is, or null if we can't read it. */
export function docKind(name: string, type = ""): DocKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (EXT[ext]) return EXT[ext];
  if (type === "application/pdf") return "pdf";
  if (type.includes("wordprocessingml")) return "docx";
  if (type.startsWith("text/")) return "text";
  if (/^image\/(png|jpeg|webp|gif)$/.test(type)) return "image";
  return null;
}

export const DOC_ICON: Record<DocKind, string> = { pdf: "📕", docx: "📘", text: "📄", image: "🖼️" };

/**
 * Whether these files can be attached here, and why not if they can't. The
 * idea's total counts documents already attached (and ones still reading).
 */
export function checkAttach(
  files: { name: string; size: number; type?: string }[],
  { already, perMessage, onIdea }: { already: number; perMessage?: boolean; onIdea: number },
): { ok: true } | { ok: false; reason: string } {
  const cap = perMessage ? MAX_DOCS_PER_MESSAGE : MAX_DOCS_PER_IDEA;
  if (already + files.length > cap) return { ok: false, reason: perMessage ? `Up to ${MAX_DOCS_PER_MESSAGE} documents with one message.` : `Up to ${MAX_DOCS_PER_IDEA} documents per idea.` };
  if (onIdea + files.length > MAX_DOCS_PER_IDEA) return { ok: false, reason: `This idea already has ${onIdea} of ${MAX_DOCS_PER_IDEA} documents.` };
  const bad = files.find((f) => !docKind(f.name, f.type));
  if (bad) return { ok: false, reason: `“${bad.name}” isn't a type we can read (PDF, Word, text, CSV or an image).` };
  const big = files.find((f) => f.size > MAX_DOC_BYTES);
  if (big) return { ok: false, reason: `“${big.name}” is over 4 MB.` };
  return { ok: true };
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Offline: no model to read it, so a transparent digest from the text itself. */
export function offlineDigest(name: string, kind: DocKind, text: string): DocDigest {
  if (kind === "image" || !text.trim()) {
    return { summary: `${kind === "image" ? "An image" : "A document"} (${name}) that couldn't be read without the AI.`, keyPoints: [], numbers: [], relevance: "" };
  }
  const sentences = clean(text)
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"'(])/)
    .filter((x) => x.length > 25 && x.length < 300);
  const numbers = [...new Set(sentences.filter((x) => /\d/.test(x) && /(%|\$|£|€|₹|\b(19|20)\d{2}\b|\b\d{2,}\b)/.test(x)))].slice(0, 5);
  return {
    summary: (sentences[0] ?? clean(text).slice(0, 200)).slice(0, 240),
    keyPoints: sentences.slice(1, 6).map((x) => x.slice(0, 220)),
    numbers: numbers.map((x) => x.slice(0, 200)),
    relevance: "",
  };
}

/** Each document's digest, labelled [D1]…, for any prompt about the idea. */
export function docsContext(docs: IdeaDocument[] | undefined): string {
  const ready = (docs ?? []).filter((d) => d.status === "ready" && d.digest);
  if (!ready.length) return "";
  return ready
    .map((d, i) => {
      const g = d.digest!;
      return [
        `[D${i + 1}] "${d.name}" (${d.kind}${d.pages ? `, ${d.pages} pages` : ""})${d.via === "existing" ? ": about what exists today" : ""}`,
        `Summary: ${g.summary}`,
        g.keyPoints.length ? `Key points: ${g.keyPoints.map((p) => `- ${p}`).join(" ")}` : "",
        g.numbers.length ? `Figures: ${g.numbers.join("; ")}` : "",
        g.relevance ? `Bearing on the idea: ${g.relevance}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}

/** The instruction that goes with the digests, wherever they're used. */
export const DOCS_RULE =
  "DOCUMENTS THE FOUNDER SHARED (digests; each was read in full). Use them: refer to them by name when they matter (\"your deck says…\"), and treat what they claim as the founder's material, not independent evidence, unless it cites a source.";

/** A user message with attachments, as the model should see it (the chips in the UI stay compact). */
export function withAttachments(content: string, attachments: Attachment[] | undefined, docs: IdeaDocument[] | undefined): string {
  if (!attachments?.length) return content;
  const lines = attachments.map((a) => {
    const d = docs?.find((x) => x.id === a.id);
    return d?.digest ? `"${a.name}": ${d.digest.summary}${d.digest.keyPoints.length ? ` (${d.digest.keyPoints.slice(0, 3).join("; ")})` : ""}` : `"${a.name}"`;
  });
  return `${content}\n\n[I've just shared ${attachments.length === 1 ? "a document" : `${attachments.length} documents`} with this message: ${lines.join(" | ")}. Look at it and respond to what it says.]`.trim();
}

export function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
