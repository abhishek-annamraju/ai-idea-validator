"use client";

import { useEffect, useState } from "react";
import { useIdeaStore } from "./store";

/**
 * True once your ideas have loaded — from your account (Neon) when you're
 * logged in, or this browser otherwise — and only after the first client
 * render, so the server-rendered page and the first client render agree.
 */
export function useHydrated(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const loaded = useIdeaStore((s) => s.hydrated);
  return mounted && loaded;
}
