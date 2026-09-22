"use client";

import {
  EVIDENCE_STATE_META,
  type DimensionKey,
  type EvidenceState,
  type Idea,
} from "@/lib/types";
import { token } from "@/lib/palette";

/**
 * The Idea Observatory graph. NOT a static mind map — each node reflects the
 * idea's current evidence state and grows an evidence count as conversations
 * happen. It's decorative-but-honest: the accessible truth lives in the
 * Confidence Map list beside it (this has role="img" with a text summary).
 */

interface NodeDef {
  key: string;
  label: string;
  primary: DimensionKey;
  dims: DimensionKey[];
  x: number;
  y: number;
  r: number;
}

const NODES: NodeDef[] = [
  { key: "idea", label: "Your idea", primary: "user_need", dims: [], x: 400, y: 60, r: 46 },
  { key: "users", label: "Users", primary: "user_need", dims: ["user_need"], x: 190, y: 170, r: 38 },
  { key: "problem", label: "Problem", primary: "problem_severity", dims: ["problem_severity"], x: 400, y: 180, r: 40 },
  { key: "solution", label: "Solution", primary: "differentiation", dims: ["differentiation"], x: 610, y: 170, r: 38 },
  { key: "economics", label: "Economics", primary: "economics", dims: ["economics", "willingness_to_pay"], x: 300, y: 300, r: 38 },
  { key: "technology", label: "Technology", primary: "technical_feasibility", dims: ["technical_feasibility"], x: 500, y: 300, r: 38 },
  { key: "competition", label: "Competition", primary: "competition", dims: ["competition"], x: 250, y: 415, r: 36 },
  { key: "market", label: "Market", primary: "market_opportunity", dims: ["market_opportunity"], x: 430, y: 425, r: 34 },
  { key: "risks", label: "Risks", primary: "regulatory_risk", dims: ["regulatory_risk"], x: 600, y: 410, r: 36 },
];

const EDGES: [string, string][] = [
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

function nodeState(idea: Idea, def: NodeDef): { state: EvidenceState; count: number } {
  if (def.key === "idea") {
    // The idea node summarises overall: contradiction if any, else best coverage.
    const states = Object.values(idea.dimensions).map((d) => d.state);
    const state: EvidenceState = states.includes("contradictory")
      ? "contradictory"
      : states.every((s) => s === "unknown")
        ? "unknown"
        : states.includes("strong")
          ? "strong"
          : states.includes("some")
            ? "some"
            : "weak";
    const count = idea.evidence.length;
    return { state, count };
  }
  const recs = def.dims.map((k) => idea.dimensions[k]);
  const state: EvidenceState = recs.some((r) => r.state === "contradictory")
    ? "contradictory"
    : recs[0]?.state ?? "unknown";
  const count = recs.reduce((n, r) => n + r.evidenceCount, 0);
  return { state, count };
}

export function ObservatoryGraph({ idea }: { idea: Idea }) {
  const byKey = Object.fromEntries(NODES.map((n) => [n.key, n]));

  return (
    <div className="card overflow-hidden bg-gradient-to-b from-paper to-warmbg/50">
      <svg
        viewBox="0 0 800 490"
        className="h-auto w-full"
        role="img"
        aria-label="Idea observatory: a living map of the idea's dimensions and their current evidence state."
      >
        {/* edges */}
        {EDGES.map(([a, b]) => {
          const na = byKey[a];
          const nb = byKey[b];
          return (
            <line
              key={`${a}-${b}`}
              x1={na.x}
              y1={na.y}
              x2={nb.x}
              y2={nb.y}
              stroke="#243447"
              strokeOpacity={0.14}
              strokeWidth={1.5}
            />
          );
        })}

        {/* nodes */}
        {NODES.map((n) => {
          const { state, count } = nodeState(idea, n);
          const meta = EVIDENCE_STATE_META[state];
          const t = token(meta.token);
          const isIdea = n.key === "idea";
          return (
            <g key={n.key}>
              {state === "contradictory" && (
                <circle cx={n.x} cy={n.y} r={n.r + 6} fill="none" stroke={t.base} strokeOpacity={0.35} strokeWidth={2} />
              )}
              <circle
                cx={n.x}
                cy={n.y}
                r={n.r}
                fill={isIdea ? "#6257D9" : t.soft}
                stroke={isIdea ? "#4B41B5" : t.base}
                strokeWidth={isIdea ? 2 : 1.6}
              />
              <text
                x={n.x}
                y={isIdea ? n.y - 2 : n.y - 3}
                textAnchor="middle"
                className="font-sans"
                fontSize={isIdea ? 15 : 13}
                fontWeight={600}
                fill={isIdea ? "#FFFDF8" : t.ink}
              >
                {n.label}
              </text>
              <text
                x={n.x}
                y={isIdea ? n.y + 16 : n.y + 13}
                textAnchor="middle"
                fontSize={10.5}
                fill={isIdea ? "#FFFFFFCC" : t.ink}
                opacity={0.75}
              >
                {isIdea ? `${count} evidence` : count > 0 ? `${count} pt${count > 1 ? "s" : ""}` : "unknown"}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
