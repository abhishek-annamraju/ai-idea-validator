import Link from "next/link";
import {
  EVIDENCE_STATE_META,
  PROVENANCE_LABELS,
  type EvidenceState,
  type Mode,
  type Provenance,
} from "@/lib/types";
import { token } from "@/lib/palette";

const PROVENANCE_TOKEN: Record<Provenance, string> = {
  fact: "moss",
  source: "teal",
  user_statement: "navy",
  ai_inference: "indigo",
  assumption: "amber",
  simulated: "terracotta",
  customer_perspective: "terracotta",
  hypothesis: "teal",
  legal_question: "coral",
  financial_assumption: "amber",
  unknown: "stone",
};

export function ProvenanceTag({ kind }: { kind: Provenance }) {
  const t = token(PROVENANCE_TOKEN[kind]);
  return (
    <span
      className="chip shrink-0 whitespace-nowrap border"
      style={{ backgroundColor: t.soft, color: t.ink, borderColor: `${t.base}44` }}
      title={`Provenance: ${PROVENANCE_LABELS[kind]}`}
    >
      {PROVENANCE_LABELS[kind]}
    </span>
  );
}

export function EvidencePill({ state, count }: { state: EvidenceState; count?: number }) {
  const meta = EVIDENCE_STATE_META[state];
  const t = token(meta.token);
  return (
    <span
      className="chip"
      style={{ backgroundColor: t.soft, color: t.ink }}
      title={meta.label}
    >
      <span aria-hidden>{meta.glyph}</span>
      <span>{meta.label}</span>
      {typeof count === "number" && count > 0 && (
        <span className="opacity-70">· {count}</span>
      )}
    </span>
  );
}

export function TokenDot({ name, size = 8 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block rounded-full"
      style={{ width: size, height: size, backgroundColor: token(name).base }}
    />
  );
}

const MODE_META: Record<Mode, { label: string; emoji: string; token: string }> = {
  hobby: { label: "Hobby", emoji: "🌱", token: "moss" },
  venture: { label: "Venture", emoji: "🚀", token: "indigo" },
  growth: { label: "Growth", emoji: "📈", token: "amber" },
};

export function ModeBadge({ mode }: { mode: Mode }) {
  const m = MODE_META[mode];
  const t = token(m.token);
  return (
    <span className="chip" style={{ backgroundColor: t.soft, color: t.ink }}>
      <span aria-hidden>{m.emoji}</span>
      {m.label} mode
    </span>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="label-eyebrow">{children}</p>;
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="btn-quiet -ml-3">
      <span aria-hidden>←</span>
      {children}
    </Link>
  );
}

export function Legend() {
  const states: EvidenceState[] = ["strong", "some", "weak", "contradictory", "unknown"];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-navy/70">
      {states.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span aria-hidden>{EVIDENCE_STATE_META[s].glyph}</span>
          {EVIDENCE_STATE_META[s].label}
        </span>
      ))}
    </div>
  );
}
