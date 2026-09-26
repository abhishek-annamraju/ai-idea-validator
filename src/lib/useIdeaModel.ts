"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { modelIdeaPart } from "./client";
import { deriveModel, isCurrentModel, modelInput, modelKey, normalizePart, PART_NAMES, type IdeaModel, type Part } from "./ideaModel";
import { useIdeaStore } from "./store";
import type { Idea } from "./types";

/**
 * Keeps "Everything in 5 mins" current: whenever what it was built from
 * changes (a chat or research wraps up), four small agents rewrite their parts
 * at once, and each part lands as soon as it's ready. Until then, the last
 * model (or one derived from what's recorded) is shown.
 */
export function useIdeaModel(
  idea: Idea,
  enabled = true,
): { model: IdeaModel; live: boolean; pending: number; refresh: () => void } {
  const setIdeaModel = useIdeaStore((s) => s.setIdeaModel);
  const key = modelKey(idea);
  const cached = idea.model && isCurrentModel(idea.model.model) ? idea.model : undefined;
  const derived = useMemo(() => (cached ? null : deriveModel(idea)), [cached, idea]);
  const [pending, setPending] = useState(0);
  const asked = useRef<string | null>(null);
  const latest = useRef(idea);
  latest.current = idea;

  const run = useCallback(
    async (force: boolean) => {
      const now = latest.current;
      const k = modelKey(now);
      if (!force && (asked.current === k || (now.model?.key === k && isCurrentModel(now.model.model)))) return;
      asked.current = k;
      const input = modelInput(now);
      setPending(PART_NAMES.length);
      let live: Part[] = [];
      await Promise.all(
        PART_NAMES.map(async (part) => {
          const raw = await modelIdeaPart(input, part).catch(() => null);
          const fresh = useIdeaStore.getState().ideas[now.id] ?? latest.current;
          const prev = fresh.model?.key === k && isCurrentModel(fresh.model.model) ? fresh.model : undefined;
          const base = prev?.model ?? (fresh.model && isCurrentModel(fresh.model.model) && fresh.model.live ? fresh.model.model : deriveModel(fresh));
          if (raw) live = [...new Set([...(prev?.parts ?? []), part])];
          // A part that didn't come back keeps what we had (or what's recorded).
          const model = raw ? { ...base, ...normalizePart(part, raw, fresh) } : base;
          setIdeaModel(fresh.id, { key: k, model, live: live.length > 0, parts: raw ? live : prev?.parts ?? [], at: Date.now() });
          setPending((n) => Math.max(0, n - 1));
        }),
      );
    },
    [setIdeaModel],
  );

  useEffect(() => {
    if (enabled && (cached?.key !== key || !cached)) void run(false);
  }, [enabled, key, cached, run]);

  return {
    model: cached?.model ?? derived ?? deriveModel(idea),
    live: Boolean(cached?.live),
    pending,
    refresh: () => void run(true),
  };
}
