import { ProvenanceTag } from "@/components/atoms";
import { Inline } from "@/components/ChatBits";
import { token } from "@/lib/palette";
import type { IdeaStructure, Provenance } from "@/lib/types";

/**
 * The evolving structured interpretation of an idea. Every block is explicitly
 * labelled with provenance so an AI inference is never shown as a fact. Each
 * part gets its own colour, emoji and **highlighted** key phrases so it reads
 * like a story, not a form.
 */

function Block({
  label,
  emoji,
  tone,
  provenance,
  value,
  empty,
}: {
  label: string;
  emoji: string;
  tone: string;
  provenance: Provenance;
  value?: string;
  empty: string;
}) {
  const has = value && value.trim().length > 0;
  const t = token(tone);
  return (
    <div
      className="relative overflow-hidden rounded-2xl border p-4 pl-5 transition-transform duration-200 hover:-translate-y-0.5"
      style={{ backgroundColor: `${t.soft}`, borderColor: `${t.base}33` }}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: t.base }} />
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider" style={{ color: t.ink }}>
          <span
            aria-hidden
            className="flex h-7 w-7 items-center justify-center rounded-full bg-paper text-base shadow-sm"
          >
            {emoji}
          </span>
          {label}
        </p>
        <ProvenanceTag kind={has ? provenance : "unknown"} />
      </div>
      <p className={`text-[15px] leading-relaxed ${has ? "text-ink/90 [&_strong]:font-semibold [&_strong]:text-ink" : "italic text-navy/45"}`}>
        {has ? <Inline text={value!} /> : empty}
      </p>
    </div>
  );
}

const METRIC_TONES = ["teal", "indigo", "terracotta", "moss", "amber", "coral"];

export function StructuredIdeaPanel({
  structure,
  assumptions,
  unknowns,
  live,
  essentials,
  footer,
}: {
  structure: IdeaStructure;
  assumptions: string[];
  unknowns: string[];
  live?: boolean;
  /** Just the core read (understanding, problem, solution): the rest waits in the Observatory. */
  essentials?: boolean;
  footer?: React.ReactNode;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="relative overflow-hidden border-b border-stone/70 bg-gradient-to-br from-indigo-soft via-paper to-amber-soft px-5 py-5">
        <div className="flex items-center justify-between">
          <p className="label-eyebrow">💭 Your idea</p>
          {live && (
            <span className="chip bg-indigo-soft text-indigo-deep">
              <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-indigo" />
              structuring live
            </span>
          )}
        </div>
        <h3 className="mt-1 font-display text-2xl font-semibold leading-snug text-ink">{structure.headline || "…"}</h3>
      </div>

      <div className="space-y-3 p-4">
        <Block label="What I understand" emoji="💡" tone="indigo" provenance="ai_inference" value={structure.understanding} empty="Still listening…" />
        <Block
          label="Problem I think you're solving"
          emoji="🎯"
          tone="coral"
          provenance="ai_inference"
          value={structure.problem}
          empty="Not clear yet. Tell me what's broken today."
        />
        <Block
          label="Potential solution I think you have in mind"
          emoji="🛠️"
          tone="teal"
          provenance="ai_inference"
          value={structure.solution}
          empty="What would you actually build or do?"
        />
        {!essentials && (
          <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Block label="Who it might help" emoji="👥" tone="terracotta" provenance="ai_inference" value={structure.users} empty="Who feels this most?" />
          <Block
            label="Why it matters to you"
            emoji="❤️"
            tone="amber"
            provenance="user_statement"
            value={structure.motivation}
            empty="What made you notice this?"
          />
        </div>
        {structure.context && (
          <Block label="Context" emoji="🌍" tone="moss" provenance="ai_inference" value={structure.context} empty="" />
        )}
          </>
        )}
      </div>

      {footer}

      {!essentials && (assumptions.length > 0 || unknowns.length > 0) && (
        <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
          <ListCard
            title="Maybe you assumed these"
            emoji="⚠️"
            tone="amber"
            tag="assumption"
            items={assumptions}
            bullet="🔸"
          />
          <ListCard title="Unknowns" emoji="❓" tone="navy" tag="unknown" items={unknowns} bullet="🔹">
            <p className="mt-3 text-xs italic text-navy/55">
              You don&apos;t need to answer these now. They&apos;re exactly what Nex helps you investigate, one conversation at a
              time. 🔍
            </p>
          </ListCard>
        </div>
      )}

      {!essentials && structure.potentialMetrics.length > 0 && (
        <div className="border-t border-stone/70 bg-warmbg/40 p-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-navy/60">📊 Potential measures</p>
          <div className="flex flex-wrap gap-2">
            {structure.potentialMetrics.map((m, i) => {
              const t = token(METRIC_TONES[i % METRIC_TONES.length]);
              return (
                <span
                  key={m}
                  className="rounded-full border px-3 py-1 text-sm font-medium"
                  style={{ backgroundColor: t.soft, color: t.ink, borderColor: `${t.base}40` }}
                >
                  <Inline text={m} />
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ListCard({
  title,
  emoji,
  tone,
  tag,
  items,
  bullet,
  children,
}: {
  title: string;
  emoji: string;
  tone: string;
  tag: Provenance;
  items: string[];
  bullet: string;
  children?: React.ReactNode;
}) {
  const t = token(tone);
  const startsWithEmoji = (s: string) => /^\p{Extended_Pictographic}/u.test(s.trim());
  return (
    <div className="rounded-2xl border p-4" style={{ backgroundColor: `${t.soft}`, borderColor: `${t.base}33` }}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: t.ink }}>
          <span aria-hidden className="mr-1">
            {emoji}
          </span>
          {title}
        </p>
        <ProvenanceTag kind={tag} />
      </div>
      <ul className="space-y-2 text-[15px] leading-snug text-ink/85">
        {items.map((a, i) => (
          <li key={i} className="flex gap-2 rounded-xl bg-paper/70 px-3 py-2">
            {!startsWithEmoji(a) && (
              <span aria-hidden className="shrink-0 text-sm">
                {bullet}
              </span>
            )}
            <span>
              <Inline text={a} />
            </span>
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
