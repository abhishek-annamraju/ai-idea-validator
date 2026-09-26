"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { modelIdea } from "./client";
import { deriveModel, modelInput, modelKey, normalizeModel, type IdeaModel } from "./ideaModel";
import { useIdeaStore } from "./store";
import type { Idea } from "./types";

/**
 * Keeps the Structured tab's model current: whenever what it was built from
 * changes (a chat or research wraps up), it's rewritten once in the background
 * and cached on the idea. Until then, the last model (or one derived from
 * what's already known) is shown.
 */
export function useIdeaModel(idea: Idea, enabled = true): { model: IdeaModel; live: boolean; updating: boolean; stale: boolean; refresh: () => void } {
  const setIdeaModel = useIdeaStore((s) => s.setIdeaModel);
  const key = modelKey(idea);
  const cached = idea.model;
  const derived = useMemo(() => (cached ? null : deriveModel(idea)), [cached, idea]);
  const [updating, setUpdating] = useState(false);
  const asked = useRef<string | null>(null);
  const latest = useRef(idea);
  latest.current = idea;

  const run = useCallback(
    async (force: boolean) => {
      const now = latest.current;
      const k = modelKey(now);
      if (!force && (asked.current === k || now.model?.key === k)) return;
      asked.current = k;
      setUpdating(true);
      try {
        const raw = await modelIdea(modelInput(now)).catch(() => null);
        const fresh = latest.current;
        if (raw) setIdeaModel(fresh.id, { key: k, model: normalizeModel(raw, fresh), live: true, at: Date.now() });
        // Offline, or it didn't work: keep a live model we already have rather than downgrade it.
        else if (!fresh.model?.live || force) setIdeaModel(fresh.id, { key: k, model: fresh.model?.live ? fresh.model.model : deriveModel(fresh), live: Boolean(fresh.model?.live), at: Date.now() });
      } finally {
        setUpdating(false);
      }
    },
    [setIdeaModel],
  );

  useEffect(() => {
    if (enabled && cached?.key !== key) void run(false);
  }, [enabled, key, cached?.key, run]);

  return {
    model: cached?.model ?? derived ?? deriveModel(idea),
    live: Boolean(cached?.live),
    updating,
    stale: cached?.key !== key,
    refresh: () => void run(true),
  };
}
