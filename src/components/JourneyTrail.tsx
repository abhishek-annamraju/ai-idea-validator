import type { Idea, JourneyKind } from "@/lib/types";

const KIND_META: Record<JourneyKind, { emoji: string; token: string }> = {
  idea: { emoji: "💡", token: "amber" },
  conversation: { emoji: "🗣️", token: "terracotta" },
  discovery: { emoji: "🔍", token: "teal" },
  perspective: { emoji: "🧭", token: "indigo" },
  uncertainty: { emoji: "⚠️", token: "amber" },
  investigation: { emoji: "🔬", token: "teal" },
  understanding: { emoji: "💡", token: "indigo" },
  experiment: { emoji: "🧪", token: "indigo" },
  decision: { emoji: "🎯", token: "moss" },
};

function timeAgo(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return `${d}d ago`;
}

export function JourneyTrail({ idea }: { idea: Idea }) {
  const events = [...idea.journey].reverse();
  return (
    <div className="card p-6">
      <p className="label-eyebrow">The journey</p>
      <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
        How your understanding evolved
      </h2>
      <ol className="mt-5 space-y-0">
        {events.map((e, i) => {
          const meta = KIND_META[e.kind];
          return (
            <li key={e.id} className="relative flex gap-4 pb-5 last:pb-0">
              {i < events.length - 1 && (
                <span
                  aria-hidden
                  className="absolute left-[15px] top-8 h-full w-px bg-stone"
                />
              )}
              <span
                className="z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warmbg text-sm ring-1 ring-stone"
                aria-hidden
              >
                {meta.emoji}
              </span>
              <div className="pt-1">
                <p className="text-sm font-medium text-ink">{e.title}</p>
                {e.detail && <p className="text-sm text-navy/65">{e.detail}</p>}
                <p className="mt-0.5 text-xs text-navy/45">{timeAgo(e.createdAt)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
