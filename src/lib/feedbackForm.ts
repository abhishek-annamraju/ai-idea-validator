/**
 * The short form in "Give feedback": three quick questions answered with a
 * tap. Shared by the pop-up and the server, which keeps only these answers.
 */
export const QUICK_FORM = [
  { id: "purpose", question: "What brought you here?", options: ["A new idea", "Growing an existing product", "Just exploring", "Something else"], multi: false },
  { id: "useful", question: "What's been most useful?", options: ["Talking to the personas", "The research team", "The Observatory", "My notes & summaries"], multi: true },
  { id: "recommend", question: "Would you recommend it to a friend?", options: ["Yes", "Maybe", "Not yet"], multi: false },
] as const;

export type QuickAnswers = Record<string, string[]>;

/** Only real questions and their listed options; null when nothing was answered. */
export function cleanAnswers(raw: unknown): QuickAnswers | null {
  if (!raw || typeof raw !== "object") return null;
  const out: QuickAnswers = {};
  for (const q of QUICK_FORM) {
    const v = (raw as Record<string, unknown>)[q.id];
    const picked = (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && (q.options as readonly string[]).includes(x));
    const unique = [...new Set(picked)].slice(0, q.multi ? q.options.length : 1);
    if (unique.length) out[q.id] = unique;
  }
  return Object.keys(out).length ? out : null;
}

/** "Recommend: Yes · Most useful: The research team" — for the admin. */
export function answersText(a: QuickAnswers | null): string[] {
  if (!a) return [];
  return QUICK_FORM.filter((q) => a[q.id]?.length).map((q) => `${q.question} ${a[q.id].join(", ")}`);
}
