"use client";

import { Inline } from "@/components/ChatBits";
import { useEffect, useRef, useState } from "react";
import { EVIDENCE_STATE_META, PROVENANCE_LABELS, type Idea } from "@/lib/types";
import { NODE_INFO, nodeCaption, summarizeNode, type NodeKey, type NodeSummary } from "@/lib/observatory";
import { token } from "@/lib/palette";

/**
 * The Idea Observatory graph. Each node reflects the idea's current evidence
 * state and grows as conversations happen. Before there's any evidence it still
 * shows what we *do* have, kept visibly separate from evidence: your own take
 * (dashed, amber, untested) and the open questions that belong to each part.
 * Click or tab to a node to see what's behind it.
 */

const LAYOUT: Record<NodeKey, { x: number; y: number; r: number }> = {
  idea: { x: 400, y: 62, r: 50 },
  users: { x: 190, y: 172, r: 42 },
  problem: { x: 400, y: 182, r: 44 },
  solution: { x: 610, y: 172, r: 42 },
  economics: { x: 300, y: 302, r: 42 },
  technology: { x: 500, y: 302, r: 42 },
  competition: { x: 245, y: 418, r: 40 },
  market: { x: 430, y: 428, r: 38 },
  risks: { x: 605, y: 412, r: 40 },
};

const EDGES: [NodeKey, NodeKey][] = [
  ["idea", "users"],
  ["idea", "problem"],
  ["idea", "solution"],
  ["problem", "economics"],
  ["solution", "technology"],
  ["economics", "competition"],
  ["technology", "market"],
  ["technology", "risks"],
  ["economics", "market"],
];

function look(s: NodeSummary) {
  if (s.key === "idea") return { fill: "#6257D9", stroke: "#4B41B5", ink: "#FFFDF8", dash: undefined };
  if (s.kind === "evidence") {
    const t = token(EVIDENCE_STATE_META[s.state].token);
    return { fill: t.soft, stroke: t.base, ink: t.ink, dash: undefined };
  }
  if (s.kind === "take") {
    const t = token("amber");
    return { fill: t.soft, stroke: t.base, ink: "#7A5418", dash: "5 4" };
  }
  if (s.kind === "questions") return { fill: "#FFFDF8", stroke: "#24344766", ink: "#243447", dash: "5 4" };
  return { fill: "#E7E3DB", stroke: "#24344722", ink: "#24344799", dash: undefined };
}

export function ObservatoryGraph({ idea }: { idea: Idea }) {
  const [selected, setSelected] = useState<NodeKey>("idea");
  const summaries = Object.fromEntries(NODE_INFO.map((n) => [n.key, summarizeNode(idea, n.key)])) as Record<
    NodeKey,
    NodeSummary
  >;
  const current = summaries[selected];

  // Choosing a part brings its details into view (they sit below the map).
  const detailRef = useRef<HTMLDivElement | null>(null);
  const picked = useRef(false);
  useEffect(() => {
    if (!picked.current) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    detailRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
  }, [selected]);
  const choose = (key: NodeKey) => {
    picked.current = true;
    setSelected(key);
    if (key === selected) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  return (
    <div className="card overflow-hidden bg-gradient-to-b from-paper to-warmbg/50">
      <svg viewBox="0 0 800 490" className="h-auto w-full" role="group" aria-label="Idea observatory map. Choose a part of your idea to see what's known about it.">
        {EDGES.map(([a, b]) => (
          <line
            key={`${a}-${b}`}
            x1={LAYOUT[a].x}
            y1={LAYOUT[a].y}
            x2={LAYOUT[b].x}
            y2={LAYOUT[b].y}
            stroke="#243447"
            strokeOpacity={0.14}
            strokeWidth={1.5}
          />
        ))}

        {NODE_INFO.map(({ key }) => {
          const s = summaries[key];
          const { x, y, r } = LAYOUT[key];
          const l = look(s);
          const isSel = key === selected;
          const isIdea = key === "idea";
          return (
            <g
              key={key}
              role="button"
              tabIndex={0}
              aria-pressed={isSel}
              aria-label={`${s.label}: ${nodeCaption(s, idea)}`}
              onClick={() => choose(key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  choose(key);
                }
              }}
              className="group cursor-pointer outline-none"
            >
              {/* selection / focus ring */}
              <circle
                cx={x}
                cy={y}
                r={r + 7}
                fill="none"
                stroke="#6257D9"
                strokeWidth={2.5}
                className={`transition-opacity ${isSel ? "opacity-60" : "opacity-0 group-hover:opacity-25 group-focus-visible:opacity-60"}`}
              />
              {s.kind === "evidence" && s.state === "contradictory" && (
                <circle cx={x} cy={y} r={r + 5} fill="none" stroke={l.stroke} strokeOpacity={0.35} strokeWidth={2} />
              )}
              <circle cx={x} cy={y} r={r} fill={l.fill} stroke={l.stroke} strokeWidth={isIdea ? 2 : 1.8} strokeDasharray={l.dash} />
              <text x={x} y={y - 3} textAnchor="middle" fontSize={isIdea ? 15.5 : 13.5} fontWeight={600} fill={l.ink}>
                {s.label}
              </text>
              <text x={x} y={y + 14} textAnchor="middle" fontSize={11} fill={l.ink} opacity={0.8}>
                {nodeCaption(s, idea)}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Legend: evidence is never confused with your take */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-stone/60 px-5 py-2.5 text-xs text-navy/65">
        <LegendDot fill={token("moss").soft} stroke={token("moss").base} label="evidence" />
        <LegendDot fill={token("amber").soft} stroke={token("amber").base} dashed label="your take (untested)" />
        <LegendDot fill="#FFFDF8" stroke="#24344766" dashed label="open questions" />
        <LegendDot fill="#E7E3DB" stroke="#24344722" label="not explored yet" />
      </div>

      <div ref={detailRef} className="scroll-mb-6">
        <NodeDetail s={current} idea={idea} />
      </div>
    </div>
  );
}

function LegendDot({ fill, stroke, dashed, label }: { fill: string; stroke: string; dashed?: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className="inline-block h-3 w-3 rounded-full"
        style={{ backgroundColor: fill, border: `1.5px ${dashed ? "dashed" : "solid"} ${stroke}` }}
      />
      {label}
    </span>
  );
}

function NodeDetail({ s, idea }: { s: NodeSummary; idea: Idea }) {
  const heading = s.key === "idea" ? "Where your idea stands" : s.label;
  return (
    <div className="border-t border-stone/60 bg-paper/80 px-5 py-4" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display text-lg font-semibold text-ink">{heading}</p>
        <span className="chip bg-warmbg text-navy/70">
          {EVIDENCE_STATE_META[s.state].glyph} {s.evidence.length ? `${s.evidence.length} evidence` : "no evidence yet"}
        </span>
      </div>

      {s.take && (
        <p className="mt-2 text-sm text-ink/85">
          <span className="mr-1.5 rounded bg-amber-soft px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#7A5418]">
            {s.key === "idea" ? "My reading" : "Your take"}
          </span>
          <Inline text={s.take} />
        </p>
      )}

      {s.evidence.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm text-ink/85">
          {s.evidence.slice(-3).map((e) => (
            <li key={e.id} className="flex gap-2">
              <span className="mt-0.5 shrink-0 rounded bg-teal-soft px-1.5 py-0.5 text-[11px] font-semibold text-teal">
                {PROVENANCE_LABELS[e.provenance]}
              </span>
              {e.statement}
            </li>
          ))}
        </ul>
      )}

      {s.questions.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy/55">
            {s.key === "idea" ? "Open assumptions & questions" : "Still open here"}
          </p>
          <ul className="mt-1 space-y-1 text-sm text-ink/80">
            {s.questions.slice(0, 3).map((q) => (
              <li key={q} className="flex gap-2">
                <span aria-hidden className="text-navy/40">
                  ?
                </span>
                <Inline text={q} />
              </li>
            ))}
          </ul>
          {s.questions.length > 3 && <p className="mt-1 text-xs text-navy/50">+{s.questions.length - 3} more in Everything Detailed</p>}
        </div>
      )}

      {s.evidence.length === 0 && (
        <p className="mt-3 text-xs text-navy/55">
          {s.kind === "unexplored"
            ? "Nobody has looked at this yet. It'll fill in as you talk to people."
            : idea.conversations.some((c) => c.endedAt)
              ? "No evidence here yet. Pick someone who can test it."
              : "Nothing's evidenced yet, and that's expected. Your first conversation starts turning takes into evidence."}
        </p>
      )}
    </div>
  );
}
