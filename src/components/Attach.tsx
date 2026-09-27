"use client";

import { useRef, useState } from "react";
import { ACCEPT, DOC_ICON, formatSize, MAX_DOCS_PER_IDEA, type Attachment, type IdeaDocument } from "@/lib/docs";
import { isStale, useDocAttach } from "@/lib/useDocAttach";
import type { Idea } from "@/lib/types";

/** The paperclip: pick up to a few documents to share. */
export function AttachButton({
  onPick,
  disabled,
  label = "Attach",
  compact,
  dark,
}: {
  onPick: (files: FileList | null) => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
  dark?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          onPick(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled}
        aria-label="Attach documents"
        title="Attach documents (PDF, Word, text, CSV or images)"
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium transition-colors disabled:opacity-40 ${
          dark ? "border-white/25 text-paper/85 hover:bg-white/10" : "border-stone bg-paper text-navy/75 hover:border-navy/30 hover:text-ink"
        } ${compact ? "h-9 w-9 justify-center" : "px-3 py-2 text-sm"}`}
      >
        <span aria-hidden>📎</span>
        {!compact && label}
      </button>
    </>
  );
}

const statusOf = (d: IdeaDocument) => (isStale(d) ? "failed" : d.status);

/** The documents picked so far, each with how its reading is going. */
export function DocChips({ docs, onRemove, dark }: { docs: IdeaDocument[]; onRemove?: (id: string) => void; dark?: boolean }) {
  if (!docs.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Attached documents">
      {docs.map((d) => {
        const s = statusOf(d);
        return (
          <li
            key={d.id}
            className={`inline-flex max-w-[16rem] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              s === "failed" ? "border-coral/50 bg-coral-soft/60 text-[#8A3B2E]" : dark ? "border-white/20 bg-white/10 text-paper" : "border-stone bg-paper text-ink/85"
            }`}
            title={s === "failed" ? d.error ?? "Couldn't read it" : d.digest?.summary ?? d.name}
          >
            <span aria-hidden>{DOC_ICON[d.kind]}</span>
            <span className="truncate">{d.name}</span>
            <span className={`shrink-0 ${dark ? "text-paper/60" : "text-navy/50"}`}>
              {s === "reading" ? (
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-indigo" />
                  reading
                </span>
              ) : s === "ready" ? (
                <span className="text-moss" aria-label="read">
                  ✓
                </span>
              ) : (
                "couldn't read"
              )}
            </span>
            {onRemove && (
              <button type="button" onClick={() => onRemove(d.id)} className="shrink-0 rounded-full px-0.5 opacity-60 hover:opacity-100" aria-label={`Remove ${d.name}`}>
                ✕
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "Reading 2 of 3…": nothing is sent until every document has been read. */
export function readingNote(docs: IdeaDocument[]): string | null {
  const reading = docs.filter((d) => statusOf(d) === "reading").length;
  return reading ? `Reading ${docs.length - reading ? `${docs.length - reading} of ${docs.length} done` : `${docs.length} ${docs.length === 1 ? "document" : "documents"}`}…` : null;
}

/** The chips on a message you sent. */
export function AttachmentChips({ attachments, dark }: { attachments?: Attachment[]; dark?: boolean }) {
  if (!attachments?.length) return null;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1">
      {attachments.map((a) => (
        <span key={a.id} className={`inline-flex max-w-[14rem] items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${dark ? "bg-white/15 text-paper" : "bg-ink/10 text-ink/80"}`} title={a.name}>
          <span aria-hidden>{DOC_ICON[a.kind]}</span>
          <span className="truncate">{a.name}</span>
        </span>
      ))}
    </span>
  );
}

/** Everything Detailed: the documents on this idea, what each one says, and room to add more. */
export function DocumentsPanel({ idea }: { idea: Idea }) {
  const docs = useDocAttach({ ideaId: idea.id, via: "idea", ideaText: `${idea.structure.headline}. ${idea.structure.problem}` });
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section aria-labelledby="docs-h" className="card px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p id="docs-h" className="label-eyebrow">
            📎 Your documents · {docs.all.length}/{MAX_DOCS_PER_IDEA}
          </p>
          <p className="text-xs text-navy/60">Each one is read in full once; every persona and the research team work from them.</p>
        </div>
        <AttachButton onPick={docs.pick} disabled={docs.full} label="Add" />
      </div>
      {docs.error && (
        <p role="alert" className="mt-2 text-xs text-coral">
          {docs.error}
        </p>
      )}
      {docs.all.length > 0 && (
        <ul className="mt-3 divide-y divide-stone/60">
          {docs.all.map((d) => {
            const s = statusOf(d);
            return (
              <li key={d.id} className="py-2">
                <div className="flex items-center justify-between gap-3">
                  <button type="button" onClick={() => setOpen(open === d.id ? null : d.id)} className="flex min-w-0 items-center gap-2 text-left" aria-expanded={open === d.id} disabled={s !== "ready"}>
                    <span aria-hidden>{DOC_ICON[d.kind]}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{d.name}</span>
                      <span className="block text-[11px] text-navy/55">
                        {formatSize(d.size)}
                        {d.pages ? ` · ${d.pages} ${d.pages === 1 ? "page" : "pages"}` : ""} · {s === "ready" ? (d.live ? "read" : d.kind === "image" ? "saved (the AI reads images when it's on)" : "text extracted") : s === "reading" ? "reading…" : d.error ?? "couldn't read"}
                        {d.via === "existing" ? " · about what exists today" : d.via !== "idea" ? " · shared in a chat" : ""}
                      </span>
                    </span>
                  </button>
                  <button type="button" onClick={() => docs.remove(d.id)} className="shrink-0 text-xs text-navy/50 hover:text-coral" aria-label={`Remove ${d.name}`}>
                    Remove
                  </button>
                </div>
                {open === d.id && d.digest && (
                  <div className="mt-2 rounded-xl bg-warmbg/70 px-3 py-2 text-sm text-ink/85">
                    <p>{d.digest.summary}</p>
                    {d.digest.keyPoints.length > 0 && (
                      <ul className="mt-1 space-y-0.5">
                        {d.digest.keyPoints.map((p) => (
                          <li key={p}>• {p}</li>
                        ))}
                      </ul>
                    )}
                    {d.digest.numbers.length > 0 && <p className="mt-1 text-xs text-navy/65">Figures: {d.digest.numbers.join(" · ")}</p>}
                    {d.digest.relevance && <p className="mt-1 text-xs font-medium text-indigo-deep">↳ {d.digest.relevance}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
