"use client";

import { useEffect, useState } from "react";

/**
 * Cycles a word in place with a soft rise. Used in the headline where
 * "Validate" is struck through and replaced by the way we'd rather you think
 * about an idea.
 */
export function RotatingWord({
  words,
  className,
  interval = 2200,
}: {
  words: string[];
  className?: string;
  interval?: number;
}) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (words.length <= 1) return;
    const t = setInterval(() => setI((v) => (v + 1) % words.length), interval);
    return () => clearInterval(t);
  }, [words.length, interval]);

  // Reserve width for the longest word to avoid layout shift.
  const longest = words.reduce((a, b) => (b.length > a.length ? b : a), "");

  return (
    // Size/colour classes go on the wrapper so the reserved width matches the visible word.
    <span className={`relative inline-grid align-baseline ${className ?? ""}`}>
      <span aria-hidden className="invisible col-start-1 row-start-1">
        {longest}
      </span>
      <span key={i} className="col-start-1 row-start-1 animate-risein">
        {words[i]}
      </span>
    </span>
  );
}
