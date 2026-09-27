"use client";

import { useCallback, useRef, useState } from "react";
import { checkAttach, docKind, MAX_DOCS_PER_IDEA, type Attachment, type IdeaDocument } from "./docs";
import { uid, now } from "./id";
import { useIdeaStore } from "./store";
import { usageHeaders } from "./usageTags";

/** A document that's been "reading" this long was abandoned (the page closed mid-read). */
const STALE_MS = 3 * 60 * 1000;
export const isStale = (d: IdeaDocument) => d.status === "reading" && Date.now() - d.addedAt > STALE_MS;

/** Send one file to its reader: each file is its own request, so they're all read at once. */
async function readOne(file: File, idea: string): Promise<Partial<IdeaDocument>> {
  const form = new FormData();
  form.append("file", file);
  form.append("idea", idea.slice(0, 600));
  try {
    const res = await fetch("/api/docs/read", { method: "POST", headers: usageHeaders(), body: form });
    const data = (await res.json().catch(() => ({}))) as Partial<IdeaDocument> & { error?: string };
    if (!res.ok || !data.digest) return { status: "failed", error: data.error ?? "Couldn't read it." };
    return { status: "ready", digest: data.digest, text: data.text, pages: data.pages, live: data.live };
  } catch {
    return { status: "failed", error: "Couldn't reach the server." };
  }
}

/**
 * Attaching documents, for an idea (they go straight onto it, so every chat
 * sees them) or before the idea exists (the new-idea page keeps them until
 * Start). In a chat, the ones picked for the next message ride along with it
 * as attachments (3 at most).
 */
export function useDocAttach({ ideaId, via, perMessage = false, ideaText = "" }: { ideaId?: string; via: string; perMessage?: boolean; ideaText?: string }) {
  const add = useIdeaStore((s) => s.addDocument);
  const update = useIdeaStore((s) => s.updateDocument);
  const drop = useIdeaStore((s) => s.removeDocument);
  const onIdea = useIdeaStore((s) => (ideaId ? s.ideas[ideaId]?.documents : undefined));
  const [local, setLocal] = useState<IdeaDocument[]>([]);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const localRef = useRef(local);
  localRef.current = local;

  const all = ideaId ? onIdea ?? [] : local;
  // In a chat, the chips are the ones picked for the next message; elsewhere, all of them.
  const pending = perMessage ? all.filter((d) => pendingIds.includes(d.id)) : all;
  const reading = pending.some((d) => d.status === "reading" && !isStale(d));

  const patch = useCallback(
    (id: string, p: Partial<IdeaDocument>) => {
      if (ideaId) update(ideaId, id, p);
      else setLocal((xs) => xs.map((d) => (d.id === id ? { ...d, ...p } : d)));
    },
    [ideaId, update],
  );

  /** `as`: where it belongs, when it isn't `via` (a growth idea's "existing" documents). */
  const pick = useCallback(
    (files: FileList | File[] | null, as?: string) => {
      const list = Array.from(files ?? []);
      if (!list.length) return;
      const current = ideaId ? useIdeaStore.getState().ideas[ideaId]?.documents ?? [] : localRef.current;
      // Already on the idea (same name and size): reuse it (it's been read) rather than use another slot.
      const same = (f: File) => current.find((d) => d.name === f.name.slice(0, 120) && d.size === f.size && d.status !== "failed");
      const known = list.filter(same);
      const fresh = list.filter((f) => !same(f));
      if (known.length && !perMessage) {
        setError(`“${known[0].name}” is already attached.`);
        if (!fresh.length) return;
      }
      const check = checkAttach(list, { already: perMessage ? pendingIds.length : current.length, perMessage, onIdea: current.length - known.length });
      if (!check.ok) {
        setError(check.reason);
        return;
      }
      if (!known.length || perMessage) setError(null);
      if (perMessage) setPendingIds((ids) => [...ids, ...known.map((f) => same(f)!.id).filter((id) => !ids.includes(id))]);
      for (const file of fresh) {
        const doc: IdeaDocument = { id: uid("doc"), name: file.name.slice(0, 120), kind: docKind(file.name, file.type)!, size: file.size, status: "reading", via: as ?? via, addedAt: now() };
        if (ideaId) add(ideaId, doc);
        else setLocal((xs) => [...xs, doc]);
        if (perMessage) setPendingIds((ids) => [...ids, doc.id]);
        void readOne(file, ideaText).then((p) => patch(doc.id, p));
      }
    },
    [ideaId, perMessage, pendingIds.length, via, ideaText, add, patch],
  );

  const remove = useCallback(
    (id: string) => {
      if (ideaId) drop(ideaId, id);
      else setLocal((xs) => xs.filter((d) => d.id !== id));
      setPendingIds((ids) => ids.filter((x) => x !== id));
    },
    [ideaId, drop],
  );

  /** The ready ones, as chips for the message being sent; the chip row then clears. */
  const take = useCallback((): Attachment[] => {
    const out = pending.filter((d) => d.status === "ready").map((d) => ({ id: d.id, name: d.name, kind: d.kind }));
    setPendingIds([]);
    return out;
  }, [pending]);

  return {
    /** Every document on the idea (or picked so far, before it exists). */
    all,
    pending,
    reading,
    error,
    pick,
    remove,
    take,
    full: all.length >= MAX_DOCS_PER_IDEA,
    clearError: () => setError(null),
  };
}
