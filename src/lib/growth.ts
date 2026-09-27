/** A growth idea is told in two parts: what exists today, then what's new. */
export function composeGrowth(base: string, change: string): string {
  const b = base.trim();
  const c = change.trim();
  return [b && `What exists today: ${b}`, c && `What I want to bring in new: ${c}`].filter(Boolean).join("\n\n");
}
