"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buddySprite } from "@/lib/buddies";
import { forgeInvestigator } from "@/lib/client";
import {
  ADJACENT,
  AGES,
  ASSUMPTIONS,
  CHALLENGE,
  DISCONFIRMING,
  DOMAINS,
  DRIVE,
  ENDS,
  EXPERIMENTS,
  FUNCTIONS,
  GOALS,
  HUMOR,
  INTERACTIONS,
  LEVELS,
  OUTPUTS,
  PERSPECTIVES,
  QUIRKS,
  RELATIONSHIPS,
  RESEARCH,
  ROLES,
  SOURCES,
  STYLES,
  TEMPLATES,
  THINKING,
  TONES,
  draftTitle,
  missionLine,
  parseInvestigator,
  personaIdOf,
  specFrom,
  type InvestigatorSpec,
} from "@/lib/investigators";
import { useIdeaStore } from "@/lib/store";

const STEPS = ["Who", "Mission", "Behaviour", "Investigation", "Make them human"] as const;

type Patch = (s: InvestigatorSpec) => InvestigatorSpec;

/**
 * Create your own investigator: a template, five short steps (with an
 * "Advanced" fold for the rest), then the forge writes their character card
 * and you meet them. They wear Nox's face, under the name you give them.
 */
export function InvestigatorBuilder({ initial, ideaId }: { initial?: InvestigatorSpec; ideaId?: string }) {
  const router = useRouter();
  const save = useIdeaStore((s) => s.saveInvestigator);
  const remove = useIdeaStore((s) => s.deleteInvestigator);
  const editing = Boolean(initial);
  const [spec, setSpec] = useState<InvestigatorSpec>(() => initial ?? specFrom());
  const [step, setStep] = useState(editing ? 1 : 0);
  const [forging, setForging] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const update = (f: Patch) => setSpec((s) => f(s));
  const back = ideaId ? `/idea/${ideaId}` : "/";

  async function forge() {
    setForging(true);
    const clean = parseInvestigator(spec) ?? spec;
    const { card } = await forgeInvestigator(clean);
    const name = clean.who.name || card.name || "Nox";
    setSpec({ ...clean, who: { ...clean.who, name }, card: { ...card, name: "" } });
    setForging(false);
    setPreview(true);
  }

  function keep() {
    const clean = parseInvestigator(spec) ?? spec;
    save(clean);
    router.push(ideaId ? `/idea/${ideaId}/talk/${personaIdOf(clean)}` : "/");
  }

  return (
    <main className="paper-grain min-h-dvh">
      <div className="relative h-36 overflow-hidden sm:h-44">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/scenes/sunset-terrace.webp" alt="" className="h-full w-full object-cover object-[50%_60%]" />
        <div className="absolute inset-0 bg-gradient-to-t from-warmbg via-warmbg/30 to-transparent" />
        <Link href={back} className="btn-ghost absolute left-4 top-4 !py-1.5 text-sm backdrop-blur">
          ← Back
        </Link>
      </div>
      <div className="mx-auto -mt-16 max-w-5xl px-4 pb-16 sm:px-6">
        <header className="relative">
          <p className="label-eyebrow">✨ {editing ? "Edit your investigator" : "Create your own investigator"}</p>
          <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">
            {preview ? `Meet ${spec.who.name || "Nox"}` : step === 0 ? "Who do you want to talk to?" : STEPS[step - 1]}
          </h1>
          {!preview && step > 0 && <Stepper step={step} onPick={setStep} />}
        </header>

        {preview ? (
          <Preview spec={spec} onEdit={() => setPreview(false)} onKeep={keep} canMeet={Boolean(ideaId)} />
        ) : step === 0 ? (
          <Templates
            onPick={(key) => {
              setSpec(specFrom(key, spec.id));
              setStep(1);
            }}
          />
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_300px]">
            <div className="card p-5 sm:p-6">
              {step === 1 && <StepWho spec={spec} update={update} />}
              {step === 2 && <StepMission spec={spec} update={update} />}
              {step === 3 && <StepBehaviour spec={spec} update={update} />}
              {step === 4 && <StepInvestigate spec={spec} update={update} />}
              {step === 5 && <StepHuman spec={spec} update={update} />}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-stone/60 pt-4">
                <button onClick={() => setStep(step - 1)} className="btn-quiet" disabled={editing && step === 1}>
                  ← {step === 1 ? "Templates" : "Back"}
                </button>
                {step < 5 ? (
                  <div className="flex gap-2">
                    <button onClick={() => void forge()} disabled={forging || !spec.mission.goals.length && !spec.mission.custom} className="btn-ghost">
                      {forging ? "Creating…" : "Skip to create"}
                    </button>
                    <button onClick={() => setStep(step + 1)} className="btn-primary">
                      Next →
                    </button>
                  </div>
                ) : (
                  <button onClick={() => void forge()} disabled={forging} className="btn-primary">
                    {forging ? "✨ Creating…" : editing ? "✨ Update investigator" : "✨ Create investigator"}
                  </button>
                )}
              </div>
            </div>
            <aside className="lg:sticky lg:top-4 lg:self-start">
              <LiveCard spec={spec} />
              {editing && (
                <div className="mt-3 text-center">
                  {confirmDelete ? (
                    <span className="flex items-center justify-center gap-2 text-sm">
                      Delete {spec.who.name || "this investigator"}?
                      <button
                        className="btn !bg-coral !px-3 !py-1 text-white"
                        onClick={() => {
                          remove(spec.id);
                          router.push(back);
                        }}
                      >
                        Delete
                      </button>
                      <button className="btn-quiet !px-3 !py-1" onClick={() => setConfirmDelete(false)}>
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button className="btn-quiet text-sm text-coral" onClick={() => setConfirmDelete(true)}>
                      🗑️ Delete investigator
                    </button>
                  )}
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}

function Stepper({ step, onPick }: { step: number; onPick: (n: number) => void }) {
  return (
    <ol className="mt-3 flex flex-wrap gap-1.5" aria-label="Steps">
      {STEPS.map((s, i) => (
        <li key={s}>
          <button
            onClick={() => onPick(i + 1)}
            aria-current={step === i + 1 ? "step" : undefined}
            className={`chip border ${step === i + 1 ? "border-indigo bg-indigo text-white" : i + 1 < step ? "border-indigo/30 bg-indigo-soft text-indigo-deep" : "border-stone bg-paper text-navy/60"}`}
          >
            {i + 1}. {s}
          </button>
        </li>
      ))}
    </ol>
  );
}

function Templates({ onPick }: { onPick: (key?: string) => void }) {
  return (
    <div className="mt-5">
      <p className="text-navy/70">Start from a template and tweak anything, or build from scratch. About 30 seconds either way.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TEMPLATES.map((t) => (
          <button key={t.key} onClick={() => onPick(t.key)} className="card flex items-start gap-3 p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-lift">
            <span className="text-2xl" aria-hidden>
              {t.emoji}
            </span>
            <span>
              <span className="block font-semibold text-ink">{t.name}</span>
              <span className="block text-sm text-navy/65">{t.tagline}</span>
            </span>
          </button>
        ))}
        <button onClick={() => onPick(undefined)} className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-stone p-4 text-left transition-colors hover:border-indigo/50">
          <span className="text-2xl" aria-hidden>
            ✏️
          </span>
          <span>
            <span className="block font-semibold text-ink">From scratch</span>
            <span className="block text-sm text-navy/65">Pick everything yourself.</span>
          </span>
        </button>
      </div>
    </div>
  );
}

// ——— Steps ————————————————————————————————————————————————————————————

function StepWho({ spec, update }: { spec: InvestigatorSpec; update: (f: Patch) => void }) {
  return (
    <div className="space-y-5">
      <Field label="Name" hint="Leave it as Nox, or give them a name.">
        <input
          className="field"
          value={spec.who.name}
          maxLength={40}
          placeholder="Nox"
          onChange={(e) => update((s) => ({ ...s, who: { ...s.who, name: e.target.value } }))}
        />
      </Field>
      <Field label="They are a…">
        <Chips options={ROLES} value={[spec.who.role]} onToggle={(v) => update((s) => ({ ...s, who: { ...s.who, role: s.who.role === v ? "" : v } }))} other={(v) => update((s) => ({ ...s, who: { ...s.who, role: v } }))} />
      </Field>
      <Field label="Relationship to you" hint="This changes how they talk to you.">
        <Chips options={RELATIONSHIPS} value={[spec.who.relationship]} onToggle={(v) => update((s) => ({ ...s, who: { ...s.who, relationship: s.who.relationship === v ? "" : v } }))} />
      </Field>
      <Field label="Their expertise" hint="Pick up to 5, or add your own.">
        <Chips
          options={DOMAINS}
          value={spec.expertise.domains}
          onToggle={(v) => update((s) => ({ ...s, expertise: { ...s.expertise, domains: toggle(s.expertise.domains, v, 5) } }))}
          other={(v) => update((s) => ({ ...s, expertise: { ...s.expertise, domains: toggle(s.expertise.domains, v, 5) } }))}
        />
      </Field>
    </div>
  );
}

function StepMission({ spec, update }: { spec: InvestigatorSpec; update: (f: Patch) => void }) {
  const keys = Object.keys(GOALS) as (keyof typeof GOALS)[];
  return (
    <div className="space-y-5">
      <Field label="What should they help you figure out?" hint="Pick one or more.">
        <div className="grid gap-2 sm:grid-cols-2">
          {keys.map((k) => {
            const on = spec.mission.goals.includes(k);
            return (
              <button
                key={k}
                onClick={() => update((s) => ({ ...s, mission: { ...s.mission, goals: toggle(s.mission.goals, k, 5) } }))}
                aria-pressed={on}
                className={`rounded-xl border p-3 text-left text-sm transition-colors ${on ? "border-indigo bg-indigo-soft/60" : "border-stone bg-paper hover:border-navy/30"}`}
              >
                <span className="block font-semibold text-ink">{GOALS[k][0]}</span>
                <span className="block text-xs text-navy/60">{GOALS[k][1]}</span>
              </button>
            );
          })}
        </div>
      </Field>
      <Field label="Something else?" hint="In your own words (optional).">
        <input
          className="field"
          maxLength={300}
          value={spec.mission.custom}
          placeholder="e.g. Find the hidden adoption barriers in hospitals"
          onChange={(e) => update((s) => ({ ...s, mission: { ...s.mission, custom: e.target.value } }))}
        />
      </Field>
    </div>
  );
}

const WARM = ["Warm", "Friendly", "Direct"] as const;
const ENERGY = ["Calm", "Curious", "Energetic"] as const;
const CHALLENGES = Object.keys(CHALLENGE) as (keyof typeof CHALLENGE)[];

function StepBehaviour({ spec, update }: { spec: InvestigatorSpec; update: (f: Patch) => void }) {
  const tones = spec.personality.tones;
  const setAxis = (axis: readonly string[], v: string) =>
    update((s) => ({ ...s, personality: { ...s.personality, tones: [v, ...s.personality.tones.filter((t) => !axis.includes(t))].slice(0, 4) } }));
  const warm = Math.max(0, WARM.findIndex((t) => tones.includes(t)));
  const energy = Math.max(0, ENERGY.findIndex((t) => tones.includes(t)));
  return (
    <div className="space-y-5">
      <Slider label="Tone" ends={["Warm", "Direct"]} steps={WARM.length} value={warm} onChange={(i) => setAxis(WARM, WARM[i])} />
      <Slider
        label="How hard should they challenge you?"
        ends={["Supportive", "Relentless"]}
        steps={4}
        value={CHALLENGES.indexOf(spec.personality.challenge)}
        caption={CHALLENGE[spec.personality.challenge][0]}
        onChange={(i) => update((s) => ({ ...s, personality: { ...s.personality, challenge: CHALLENGES[i] } }))}
      />
      <Slider label="Energy" ends={["Calm", "Energetic"]} steps={ENERGY.length} value={energy} onChange={(i) => setAxis(ENERGY, ENERGY[i])} />
      <Field label="How should they think?" hint="Pick a few.">
        <KeyChips map={THINKING} value={spec.thinking} max={6} label={(v) => v[0]} title={(v) => v[1]} onChange={(v) => update((s) => ({ ...s, thinking: v }))} />
      </Field>
    </div>
  );
}

function StepInvestigate({ spec, update }: { spec: InvestigatorSpec; update: (f: Patch) => void }) {
  const inv = spec.investigation;
  const set = (patch: Partial<InvestigatorSpec["investigation"]>) => update((s) => ({ ...s, investigation: { ...s.investigation, ...patch } }));
  return (
    <div className="space-y-5">
      <Field label="Should they look things up?">
        <Segmented map={RESEARCH} value={inv.research} onChange={(v) => set({ research: v })} />
      </Field>
      <Field label="Challenge assumptions">
        <Segmented map={ASSUMPTIONS} value={inv.assumptions} onChange={(v) => set({ assumptions: v })} />
      </Field>
      <Field label="Look for evidence that you're wrong">
        <Segmented map={DISCONFIRMING} value={inv.disconfirming} onChange={(v) => set({ disconfirming: v })} />
      </Field>
      <Field label="Suggest experiments">
        <Segmented map={EXPERIMENTS} value={inv.experiments} onChange={(v) => set({ experiments: v })} />
      </Field>
    </div>
  );
}

function StepHuman({ spec, update }: { spec: InvestigatorSpec; update: (f: Patch) => void }) {
  const c = spec.conversation;
  const o = spec.outputs;
  return (
    <div className="space-y-5">
      <Field label="Background" hint="Who are they, in a sentence?">
        <textarea
          className="field min-h-[72px]"
          maxLength={300}
          value={spec.flavor.background}
          placeholder="e.g. Former pharmaceutical R&D leader who spent 20 years working with biotech startups."
          onChange={(e) => update((s) => ({ ...s, flavor: { ...s.flavor, background: e.target.value } }))}
        />
      </Field>
      <Field label="Anything they should avoid, or always keep in mind?">
        <textarea
          className="field min-h-[60px]"
          maxLength={400}
          value={spec.boundaries}
          placeholder="e.g. Don't be overly optimistic. Don't use startup jargon."
          onChange={(e) => update((s) => ({ ...s, boundaries: e.target.value }))}
        />
      </Field>

      <details className="group rounded-2xl border border-stone bg-warmbg/40 p-4">
        <summary className="cursor-pointer list-none font-semibold text-ink">
          Advanced <span className="text-sm font-normal text-navy/55">· expertise, style, outputs, point of view…</span>{" "}
          <span aria-hidden className="inline-block transition-transform group-open:rotate-180">
            ⌄
          </span>
        </summary>
        <div className="mt-4 space-y-5">
          <Field label="Functional expertise">
            <Chips options={FUNCTIONS} value={spec.expertise.functions} onToggle={(v) => update((s) => ({ ...s, expertise: { ...s.expertise, functions: toggle(s.expertise.functions, v, 5) } }))} />
          </Field>
          <Field label="Experience level">
            <Segmented map={LEVELS} value={spec.expertise.level} onChange={(v) => update((s) => ({ ...s, expertise: { ...s.expertise, level: v } }))} />
          </Field>
          <Field label="Experience they draw from">
            <KeyChips map={PERSPECTIVES} value={spec.expertise.perspective} max={4} onChange={(v) => update((s) => ({ ...s, expertise: { ...s.expertise, perspective: v } }))} />
          </Field>
          <Field label="Tone (2–4)">
            <Chips options={TONES} value={spec.personality.tones} onToggle={(v) => update((s) => ({ ...s, personality: { ...s.personality, tones: toggle(s.personality.tones, v, 4) } }))} />
          </Field>
          <Field label="Communication style">
            <Segmented map={STYLES} value={spec.personality.style} short onChange={(v) => update((s) => ({ ...s, personality: { ...s.personality, style: v } }))} />
          </Field>
          <Field label="Humour">
            <Segmented map={HUMOR} value={spec.personality.humor} short onChange={(v) => update((s) => ({ ...s, personality: { ...s.personality, humor: v } }))} />
          </Field>
          <Field label="Research sources">
            <Chips options={SOURCES} value={spec.investigation.sources} onToggle={(v) => update((s) => ({ ...s, investigation: { ...s.investigation, sources: toggle(s.investigation.sources, v, 6) } }))} />
          </Field>
          <Field label="Bring up adjacent opportunities">
            <Segmented map={ADJACENT} value={spec.investigation.adjacent} onChange={(v) => update((s) => ({ ...s, investigation: { ...s.investigation, adjacent: v } }))} />
          </Field>
          <Field label="How they interact">
            <Chips options={INTERACTIONS} value={c.interaction} onToggle={(v) => update((s) => ({ ...s, conversation: { ...s.conversation, interaction: toggle(s.conversation.interaction, v, 6) } }))} />
          </Field>
          <Field label="Who drives the conversation?">
            <Segmented map={DRIVE} value={c.drive} label={(v) => v[0]} onChange={(v) => update((s) => ({ ...s, conversation: { ...s.conversation, drive: v } }))} />
          </Field>
          <div className="flex flex-wrap gap-4">
            <Toggle label="Can disagree with me" on={c.canDisagree} onChange={(v) => update((s) => ({ ...s, conversation: { ...s.conversation, canDisagree: v } }))} />
            <Toggle label="Can change their mind" on={c.canChangeMind} onChange={(v) => update((s) => ({ ...s, conversation: { ...s.conversation, canChangeMind: v } }))} />
          </div>
          <Field label="What should they leave you with?">
            <KeyChips map={OUTPUTS} value={o.items} max={8} onChange={(v) => update((s) => ({ ...s, outputs: { ...s.outputs, items: v } }))} />
          </Field>
          <Field label="At the end">
            <Segmented map={ENDS} value={o.end} short onChange={(v) => update((s) => ({ ...s, outputs: { ...s.outputs, end: v } }))} />
          </Field>
          <Field label="What do they believe?" hint="A lens they argue from, never treated as fact.">
            <input
              className="field"
              maxLength={300}
              value={spec.pointOfView}
              placeholder="e.g. Most startup ideas fail because distribution is harder than product."
              onChange={(e) => update((s) => ({ ...s, pointOfView: e.target.value }))}
            />
          </Field>
          <Field label="Quirks">
            <Chips options={QUIRKS} value={spec.flavor.quirks} onToggle={(v) => update((s) => ({ ...s, flavor: { ...s.flavor, quirks: toggle(s.flavor.quirks, v, 4) } }))} />
          </Field>
          <Field label="Signature phrase">
            <input
              className="field"
              maxLength={120}
              value={spec.flavor.signature}
              placeholder="e.g. Let's separate what we know from what we hope."
              onChange={(e) => update((s) => ({ ...s, flavor: { ...s.flavor, signature: e.target.value } }))}
            />
          </Field>
          <Field label="Age">
            <Chips options={AGES} value={[spec.flavor.age]} onToggle={(v) => update((s) => ({ ...s, flavor: { ...s.flavor, age: s.flavor.age === v ? "" : v } }))} />
          </Field>
        </div>
      </details>
    </div>
  );
}

// ——— Preview ——————————————————————————————————————————————————————————

function LiveCard({ spec }: { spec: InvestigatorSpec }) {
  const title = spec.card?.title || draftTitle(spec);
  return (
    <div className="card overflow-hidden">
      <div className="relative h-40 bg-gradient-to-b from-[#F6C9A4] to-[#FBE3CF]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={buddySprite("nox", spec.personality.challenge === "tough" || spec.personality.challenge === "relentless" ? "unconvinced" : "explain")} alt="" className="absolute bottom-0 left-1/2 h-40 -translate-x-1/2 object-contain" />
      </div>
      <div className="p-4">
        <p className="font-display text-xl font-semibold text-ink">{spec.who.name || "Nox"}</p>
        <p className="text-sm text-navy/65">{title}</p>
        <p className="mt-2 text-sm italic text-navy/75">&ldquo;{missionLine(spec)}&rdquo;</p>
        <div className="mt-2 flex flex-wrap gap-1">
          <span className="chip bg-indigo-soft text-indigo-deep">{CHALLENGE[spec.personality.challenge][0]}</span>
          {spec.personality.tones.map((t) => (
            <span key={t} className="chip bg-stone/60 text-navy/70">
              {t}
            </span>
          ))}
          {spec.thinking.slice(0, 3).map((t) => (
            <span key={t} className="chip bg-teal-soft text-[#276B68]">
              {THINKING[t][0]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Preview({ spec, onEdit, onKeep, canMeet }: { spec: InvestigatorSpec; onEdit: () => void; onKeep: () => void; canMeet: boolean }) {
  const card = spec.card;
  const name = spec.who.name || "Nox";
  return (
    <div className="mt-5 grid items-start gap-5 md:grid-cols-[280px_1fr]">
      <div className="card overflow-hidden">
        <div className="relative h-72 bg-[url('/scenes/sunset-terrace.webp')] bg-cover bg-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={buddySprite("nox", "wink")} alt={`${name}, wearing Nox's look: curly hair, round glasses, a hoodie and an olive jacket`} className="absolute bottom-0 left-1/2 h-64 -translate-x-1/2 object-contain drop-shadow-lg" />
        </div>
      </div>
      <div className="card p-5 sm:p-6">
        <p className="font-display text-2xl font-semibold text-ink">{name}</p>
        <p className="text-navy/65">{card?.title || draftTitle(spec)}</p>
        {card?.tagline && <p className="mt-2 italic text-navy/80">&ldquo;{card.tagline}&rdquo;</p>}
        {card?.bio && <p className="mt-3 text-ink/85">{card.bio}</p>}
        {card?.signatureBehaviors?.length ? (
          <ul className="mt-3 space-y-1 text-sm text-navy/75">
            {card.signatureBehaviors.map((b) => (
              <li key={b}>
                <span aria-hidden className="text-navy/40">• </span>
                {b}
              </li>
            ))}
          </ul>
        ) : null}
        {card?.openers?.[0] && (
          <div className="mt-4 flex items-end gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={buddySprite("nox", "explain")} alt="" className="h-12 w-12 rounded-full bg-teal-soft object-cover object-top" />
            <p className="rounded-2xl rounded-bl-md border border-teal/30 bg-paper px-4 py-2.5 text-ink shadow-card">{card.openers[0]}</p>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={onKeep} className="btn-primary">
            {canMeet ? `Save & meet ${name} →` : "Save to my library"}
          </button>
          <button onClick={onEdit} className="btn-ghost">
            ✏️ Edit
          </button>
        </div>
        <p className="mt-3 text-xs text-navy/50">Saved to your library: you can talk to {name} about any of your ideas.</p>
      </div>
    </div>
  );
}

// ——— Bits ——————————————————————————————————————————————————————————————

function toggle<T extends string>(xs: T[], v: T, max: number): T[] {
  return xs.includes(v) ? xs.filter((x) => x !== v) : [...xs, v].slice(-max);
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="font-semibold text-ink">
        {label} {hint && <span className="text-sm font-normal text-navy/55">· {hint}</span>}
      </p>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Chips({ options, value, onToggle, other }: { options: readonly string[]; value: string[]; onToggle: (v: string) => void; other?: (v: string) => void }) {
  const [draft, setDraft] = useState("");
  const extra = value.filter((v) => v && !options.includes(v));
  return (
    <div className="flex flex-wrap gap-1.5">
      {[...options, ...extra].map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            onClick={() => onToggle(o)}
            aria-pressed={on}
            className={`chip border text-sm ${on ? "border-indigo bg-indigo text-white" : "border-stone bg-paper text-navy/75 hover:border-navy/30"}`}
          >
            {o}
          </button>
        );
      })}
      {other && (
        <form
          className="inline-flex"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) other(draft.trim().slice(0, 40));
            setDraft("");
          }}
        >
          <input className="field !w-32 !rounded-full !px-3 !py-1 text-sm" placeholder="+ Other" value={draft} maxLength={40} onChange={(e) => setDraft(e.target.value)} />
        </form>
      )}
    </div>
  );
}

function KeyChips<M extends Record<string, unknown>>({
  map,
  value,
  max,
  onChange,
  label = (v) => String(v),
  title,
}: {
  map: M;
  value: (keyof M & string)[];
  max: number;
  onChange: (v: (keyof M & string)[]) => void;
  label?: (v: M[keyof M]) => string;
  title?: (v: M[keyof M]) => string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {(Object.keys(map) as (keyof M & string)[]).map((k) => {
        const on = value.includes(k);
        return (
          <button
            key={k}
            onClick={() => onChange(toggle(value, k, max))}
            aria-pressed={on}
            title={title?.(map[k])}
            className={`chip border text-sm ${on ? "border-indigo bg-indigo text-white" : "border-stone bg-paper text-navy/75 hover:border-navy/30"}`}
          >
            {label(map[k])}
          </button>
        );
      })}
    </div>
  );
}

function Segmented<M extends Record<string, unknown>>({
  map,
  value,
  onChange,
  label = (v) => String(v),
  short = false,
}: {
  map: M;
  value: keyof M & string;
  onChange: (v: keyof M & string) => void;
  label?: (v: M[keyof M]) => string;
  short?: boolean;
}) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1.5">
      {(Object.keys(map) as (keyof M & string)[]).map((k) => {
        const on = value === k;
        const text = label(map[k]);
        return (
          <button
            key={k}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(k)}
            title={text}
            className={`chip border text-sm ${on ? "border-indigo bg-indigo text-white" : "border-stone bg-paper text-navy/75 hover:border-navy/30"}`}
          >
            {short ? text.split(":")[0] : text}
          </button>
        );
      })}
    </div>
  );
}

function Slider({ label, ends, steps, value, onChange, caption }: { label: string; ends: [string, string]; steps: number; value: number; onChange: (i: number) => void; caption?: string }) {
  const id = useMemo(() => `s-${label.replace(/\W+/g, "-").toLowerCase()}`, [label]);
  return (
    <div>
      <label htmlFor={id} className="font-semibold text-ink">
        {label} {caption && <span className="text-sm font-normal text-indigo-deep">· {caption}</span>}
      </label>
      <input id={id} type="range" min={0} max={steps - 1} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full accent-indigo" />
      <div className="flex justify-between text-xs text-navy/55">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-indigo" />
      {label}
    </label>
  );
}
