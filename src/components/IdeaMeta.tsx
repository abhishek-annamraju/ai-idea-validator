import Link from "next/link";
import { ideaMetrics, formatDuration } from "@/lib/metrics";
import type { Idea } from "@/lib/types";

export function MetricsPanel({ idea }: { idea: Idea }) {
  const m = ideaMetrics(idea);
  const stats: [string, string | number][] = [
    ["Conversations", m.conversations],
    ["Perspectives", m.personasUsed],
    ["Evidence points", m.evidencePoints],
    ["Sources", m.sourceDiversity],
    ["Contradictions", m.contradictions],
    ["Open unknowns", m.openUnknowns],
  ];
  return (
    <div className="card p-6">
      <p className="label-eyebrow">Investigation so far</p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-warmbg/70 p-3 text-center">
            <div className="font-mono text-xl font-semibold text-ink">{value}</div>
            <div className="text-[11px] leading-tight text-navy/60">{label}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-xl bg-indigo-soft/50 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-deep">
          Time to meaningful next action
        </p>
        <p className="mt-0.5 text-sm text-ink/85">
          {m.hasNextAction
            ? `Reached in ${formatDuration(m.timeToNextActionMs)}.`
            : "Not yet — the goal is a concrete thing you could actually test."}
        </p>
      </div>
    </div>
  );
}

export function ExperimentsPanel({ idea }: { idea: Idea }) {
  if (idea.experiments.length === 0) {
    return (
      <div className="card p-6">
        <p className="label-eyebrow">Experiments</p>
        <p className="mt-2 text-sm text-navy/65">
          No experiments yet. When you&apos;re ready to turn an unknown into a real
          test, talk to the{" "}
          <Link
            href={`/idea/${idea.id}/talk/experiment_designer`}
            className="font-medium text-indigo underline decoration-indigo/40"
          >
            🧪 Experiment Designer
          </Link>
          .
        </p>
      </div>
    );
  }
  return (
    <div className="card p-6">
      <p className="label-eyebrow">Experiments</p>
      <ul className="mt-3 space-y-3">
        {idea.experiments.map((e) => (
          <li key={e.id} className="rounded-xl border border-stone/70 p-4">
            <div className="flex items-center justify-between">
              <span className="chip bg-indigo-soft text-indigo-deep capitalize">
                {e.status}
              </span>
            </div>
            <p className="mt-2 text-sm">
              <span className="font-medium text-ink">Hypothesis:</span>{" "}
              <span className="text-ink/85">{e.hypothesis}</span>
            </p>
            <p className="mt-1 text-sm">
              <span className="font-medium text-ink">Test:</span>{" "}
              <span className="text-ink/85">{e.experiment}</span>
            </p>
            <p className="mt-1 text-sm">
              <span className="font-medium text-ink">Expected signal:</span>{" "}
              <span className="text-ink/85">{e.expectedSignal}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
