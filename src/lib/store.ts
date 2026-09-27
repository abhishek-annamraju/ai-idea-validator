"use client";

import { docsContext, MAX_DOCS_PER_IDEA, type IdeaDocument } from "./docs";
import { create } from "zustand";
import { persist, createJSONStorage, type PersistStorage } from "zustand/middleware";
import { signedInUsername, userScopedStorage } from "./auth/browserStorage";
import { serverStorage } from "./ideas/serverStorage";
import { parseInvestigator, type InvestigatorSpec } from "./investigators";
import {
  makeEmptyDimensions,
  type ChatMessage,
  type ConversationRecord,
  type Experiment,
  type Idea,
  type IdeaNote,
  type IdeaStructure,
  type InvestigationMessage,
  type InvestigationResult,
  type JourneyEvent,
  type JourneyKind,
  type Mode,
  type CustomerTrio,
  type TableNote,
  type PitchChange,
  type FounderUnknown,
  type FounderThesis,
  type SmePerspective,
} from "./types";
import { uid, now } from "./id";
import { applyInvestigationResult } from "./evidenceEngine";
import { markConcluded, observatoryUpdate } from "./research/director";
import type { ResearchSession } from "./research/types";
import {
  detectInitialAssumptions,
  detectInitialUnknowns,
  structureIdea,
} from "./ideaCapture";

interface IdeaState {
  ideas: Record<string, Idea>;
  order: string[]; // most-recent first
  /** Your investigator library: investigators you created, reusable on any idea. */
  investigators: Record<string, InvestigatorSpec>;
  saveInvestigator: (spec: InvestigatorSpec) => void;
  deleteInvestigator: (id: string) => void;
  /** Your ideas have loaded (from your account, or this browser when not logged in). */
  hydrated: boolean;
  /** Loading them failed: nothing is saved until they load. */
  loadError: string | null;

  createIdea: (
    mode: Mode,
    rawInput: string,
    seed?: { structure?: IdeaStructure; assumptions?: string[]; unknowns?: string[]; documents?: IdeaDocument[] },
  ) => string;
  /** Documents: added as they're picked (reading), updated once read, removable. */
  addDocument: (ideaId: string, doc: IdeaDocument) => void;
  updateDocument: (ideaId: string, docId: string, patch: Partial<IdeaDocument>) => void;
  removeDocument: (ideaId: string, docId: string) => void;
  /** Keep a highlighted passage or a summary in your notes (the same text twice is kept once). */
  addNote: (ideaId: string, note: Omit<IdeaNote, "id" | "createdAt">) => void;
  removeNote: (ideaId: string, noteId: string) => void;
  updateStructure: (id: string, structure: IdeaStructure) => void;
  deleteIdea: (id: string) => void;

  startConversation: (ideaId: string, personaId: string, personaName?: string) => string;
  appendMessages: (ideaId: string, convId: string, messages: ChatMessage[]) => void;
  /** Who the SME is, this conversation (her lived-experience role). */
  setConversationSme: (ideaId: string, convId: string, sme: SmePerspective) => void;
  setConversationCustomers: (ideaId: string, convId: string, customers: CustomerTrio) => void;
  /** The Investor Team: what's been tracked at the table, and the pitch if it moved. */
  appendTableState: (ideaId: string, convId: string, notes: TableNote[], pitch?: PitchChange, founder?: { unknowns?: FounderUnknown[]; thesis?: FounderThesis }) => void;
  concludeConversation: (
    ideaId: string,
    convId: string,
    personaId: string,
    result: InvestigationResult,
  ) => void;

  addExperiment: (ideaId: string, exp: Omit<Experiment, "id" | "createdAt" | "status"> & { status?: Experiment["status"] }) => void;
  updateExperiment: (ideaId: string, expId: string, patch: Partial<Experiment>) => void;
  setNextAction: (ideaId: string, action: string) => void;
  setNexNote: (ideaId: string, note: { key: string; text: string; emotion?: string }) => void;
  setIdeaModel: (ideaId: string, model: NonNullable<Idea["model"]>) => void;
  addMessages: (ideaId: string, messages: InvestigationMessage[]) => void;
  markThreadRead: (ideaId: string, threadId: string) => void;

  /** Hire the research team: a new session on the idea. */
  startResearchSession: (ideaId: string, session: ResearchSession) => void;
  /**
   * Change a research session. Anything new it found flows straight into the
   * Observatory (evidence, open questions, risks) through the evidence engine.
   */
  updateResearch: (ideaId: string, sessionId: string, change: (s: ResearchSession) => ResearchSession) => void;
  /**
   * You said goodbye to the research team and saw what changed: apply it to the
   * idea (reframing, assumptions tested, questions answered…), or just note that
   * you didn't.
   */
  concludeResearch: (ideaId: string, sessionId: string, result: InvestigationResult, apply: boolean) => void;
}

function pushJourney(idea: Idea, kind: JourneyKind, title: string, detail?: string, personaId?: string) {
  const ev: JourneyEvent = { id: uid("j"), kind, title, detail, personaId, createdAt: now() };
  idea.journey.push(ev);
}

/** New documents reach the research team too (their context is otherwise set when a session starts). */
function withDocuments(idea: Idea, documents: IdeaDocument[]): Idea {
  const text = docsContext(documents) || undefined;
  return { ...idea, documents, research: idea.research?.map((r) => (r.context.documents === text ? r : { ...r, context: { ...r.context, documents: text } })), updatedAt: now() };
}

function newIdea(
  mode: Mode,
  rawInput: string,
  structure: IdeaStructure,
  assumptions?: string[],
  unknowns?: string[],
): Idea {
  const ts = now();
  const assumptionList = assumptions?.length ? assumptions : detectInitialAssumptions(structure);
  const unknownList = unknowns?.length ? unknowns : detectInitialUnknowns(structure);
  const idea: Idea = {
    id: uid("idea"),
    mode,
    status: "captured",
    rawInput,
    structure,
    dimensions: makeEmptyDimensions(),
    evidence: [],
    assumptions: assumptionList.map((s) => ({
      id: uid("as"),
      statement: s,
      tested: false,
      createdAt: ts,
    })),
    unknowns: unknownList.map((q) => ({
      id: uid("un"),
      question: q,
      resolved: false,
      createdAt: ts,
    })),
    risks: [],
    conversations: [],
    experiments: [],
    journey: [],
    personasVisited: [],
    createdAt: ts,
    updatedAt: ts,
  };
  pushJourney(idea, "idea", "Idea captured", structure.headline);
  return idea;
}

const STORE_KEY = "ei-idea-store-v1";

/** When you're logged in, ideas are saved to your account (see ideas/serverStorage.ts). */
const username = typeof document === "undefined" ? null : signedInUsername();
export const ideaSync = username ? serverStorage({ legacyKey: STORE_KEY, username }) : null;

export const useIdeaStore = create<IdeaState>()(
  persist(
    (set, get) => ({
      ideas: {},
      order: [],
      hydrated: false,
      loadError: null,

      createIdea: (mode, rawInput, seed) => {
        const struct = seed?.structure ?? structureIdea(rawInput);
        const idea = newIdea(mode, rawInput, struct, seed?.assumptions, seed?.unknowns);
        if (seed?.documents?.length) idea.documents = seed.documents.slice(0, MAX_DOCS_PER_IDEA);
        set((s) => ({
          ideas: { ...s.ideas, [idea.id]: idea },
          order: [idea.id, ...s.order],
        }));
        return idea.id;
      },

      addDocument: (ideaId, doc) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea || (idea.documents ?? []).length >= MAX_DOCS_PER_IDEA) return s;
          return { ideas: { ...s.ideas, [ideaId]: withDocuments(idea, [...(idea.documents ?? []), doc]) } };
        }),

      updateDocument: (ideaId, docId, patch) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea?.documents?.some((d) => d.id === docId)) return s;
          return { ideas: { ...s.ideas, [ideaId]: withDocuments(idea, idea.documents.map((d) => (d.id === docId ? { ...d, ...patch } : d))) } };
        }),

      removeDocument: (ideaId, docId) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea?.documents) return s;
          return { ideas: { ...s.ideas, [ideaId]: withDocuments(idea, idea.documents.filter((d) => d.id !== docId)) } };
        }),

      addNote: (ideaId, note) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          const text = note.text.trim();
          if (!idea || !text || (idea.notes ?? []).some((n) => n.text === text)) return s;
          const notes = [...(idea.notes ?? []), { ...note, text: text.slice(0, 4000), id: uid("note"), createdAt: now() }];
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, notes, updatedAt: now() } } };
        }),

      removeNote: (ideaId, noteId) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea?.notes) return s;
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, notes: idea.notes.filter((n) => n.id !== noteId), updatedAt: now() } } };
        }),

      updateStructure: (id, structure) =>
        set((s) => {
          const idea = s.ideas[id];
          if (!idea) return s;
          return {
            ideas: {
              ...s.ideas,
              [id]: { ...idea, structure, updatedAt: now() },
            },
          };
        }),

      deleteIdea: (id) =>
        set((s) => {
          const ideas = { ...s.ideas };
          delete ideas[id];
          return { ideas, order: s.order.filter((x) => x !== id) };
        }),

      startConversation: (ideaId, personaId, personaName) => {
        const convId = uid("conv");
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const conv: ConversationRecord = {
            id: convId,
            personaId,
            ...(personaName ? { personaName } : {}),
            startedAt: now(),
            messages: [],
          };
          const draft: Idea = {
            ...idea,
            status: idea.status === "captured" ? "investigating" : idea.status,
            conversations: [...idea.conversations, conv],
            updatedAt: now(),
          };
          return { ideas: { ...s.ideas, [ideaId]: draft } };
        });
        return convId;
      },

      setConversationSme: (ideaId, convId, sme) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const conversations = idea.conversations.map((c) => (c.id === convId ? { ...c, sme } : c));
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, conversations, updatedAt: now() } } };
        }),

      setConversationCustomers: (ideaId, convId, customers) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const conversations = idea.conversations.map((c) => (c.id === convId ? { ...c, customers } : c));
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, conversations, updatedAt: now() } } };
        }),

      appendTableState: (ideaId, convId, notes, pitch, founder) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea || (!notes.length && !pitch?.text && !founder?.unknowns?.length && !founder?.thesis)) return s;
          const conversations = idea.conversations.map((c) => {
            if (c.id !== convId) return c;
            // Founder unknowns are updated in place (same id) or added.
            const unknowns = [...(c.unknowns ?? [])];
            for (const u of founder?.unknowns ?? []) {
              const at = unknowns.findIndex((x) => x.id === u.id);
              if (at >= 0) unknowns[at] = u;
              else unknowns.push(u);
            }
            return {
              ...c,
              notes: [...(c.notes ?? []), ...notes],
              pitches: pitch?.text ? [...(c.pitches ?? []), { ...pitch, createdAt: now() }] : c.pitches,
              ...(founder?.unknowns?.length ? { unknowns } : {}),
              ...(founder?.thesis ? { thesis: { ...(c.thesis ?? {}), ...founder.thesis } } : {}),
            };
          });
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, conversations, updatedAt: now() } } };
        }),

      appendMessages: (ideaId, convId, messages) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const conversations = idea.conversations.map((c) =>
            c.id === convId ? { ...c, messages: [...c.messages, ...messages] } : c,
          );
          return {
            ideas: {
              ...s.ideas,
              [ideaId]: { ...idea, conversations, updatedAt: now() },
            },
          };
        }),

      concludeConversation: (ideaId, convId, personaId, result) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          // Apply evidence deltas via the engine.
          let updated = applyInvestigationResult(idea, personaId, result);
          // The Investor Team's pitch joins the idea's pitch history.
          const pitch = (result.businessCase?.pitch ?? result.founderSnapshot?.thesis)?.trim();
          if (pitch && updated.pitchHistory?.[updated.pitchHistory.length - 1]?.text !== pitch) {
            // How it got here: the last step at the table that led to this pitch, if there was one.
            const step = [...(idea.conversations.find((c) => c.id === convId)?.pitches ?? [])].reverse().find((v) => v.text.trim() === pitch);
            updated = { ...updated, pitchHistory: [...(updated.pitchHistory ?? []), { ...(step ?? {}), text: pitch, createdAt: now() }] };
          }
          updated = {
            ...updated,
            conversations: updated.conversations.map((c) =>
              c.id === convId ? { ...c, endedAt: now(), result } : c,
            ),
          };
          const persona = personaId;
          pushJourney(updated, "conversation", `Talked with ${persona}`);
          pushJourney(updated, "understanding", "Understanding updated", result.after, personaId);
          if (result.newEvidence.length)
            pushJourney(updated, "discovery", `${result.newEvidence.length} new evidence point(s)`, undefined, personaId);
          if (result.newUnknowns.length)
            pushJourney(updated, "uncertainty", `${result.newUnknowns.length} new unknown(s) surfaced`, undefined, personaId);
          return { ideas: { ...s.ideas, [ideaId]: updated } };
        }),

      addExperiment: (ideaId, exp) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const experiment: Experiment = {
            id: uid("exp"),
            createdAt: now(),
            status: exp.status ?? "proposed",
            hypothesis: exp.hypothesis,
            experiment: exp.experiment,
            expectedSignal: exp.expectedSignal,
            result: exp.result,
            updatedBelief: exp.updatedBelief,
          };
          const draft = {
            ...idea,
            status: "experimenting" as const,
            experiments: [...idea.experiments, experiment],
            updatedAt: now(),
          };
          pushJourney(draft, "experiment", "Experiment designed", experiment.hypothesis);
          return { ideas: { ...s.ideas, [ideaId]: draft } };
        }),

      updateExperiment: (ideaId, expId, patch) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const experiments = idea.experiments.map((e) =>
            e.id === expId ? { ...e, ...patch } : e,
          );
          return {
            ideas: { ...s.ideas, [ideaId]: { ...idea, experiments, updatedAt: now() } },
          };
        }),

      // Cosmetic: doesn't bump updatedAt or touch the journey.
      setNexNote: (ideaId, note) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, nexNote: note } } };
        }),

      // The Structured tab's model: derived, so it doesn't bump updatedAt either.
      setIdeaModel: (ideaId, model) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, model } } };
        }),

      // Texts on the Observatory phone. Cosmetic too: no updatedAt bump.
      addMessages: (ideaId, messages) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea || !messages.length) return s;
          const known = new Set((idea.messages ?? []).map((m) => m.id));
          const fresh = messages.filter((m) => !known.has(m.id));
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, messages: [...(idea.messages ?? []), ...fresh] } } };
        }),

      markThreadRead: (ideaId, threadId) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea?.messages?.some((m) => m.threadId === threadId && !m.read)) return s;
          const messages = idea.messages.map((m) => (m.threadId === threadId ? { ...m, read: true } : m));
          return { ideas: { ...s.ideas, [ideaId]: { ...idea, messages } } };
        }),

      startResearchSession: (ideaId, session) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const draft: Idea = { ...idea, research: [...(idea.research ?? []), session], status: "investigating", updatedAt: now() };
          pushJourney(draft, "investigation", "Research team hired", "Naya, Aarini and Vera met you and started investigating.", "researcher");
          return { ideas: { ...s.ideas, [ideaId]: draft } };
        }),

      updateResearch: (ideaId, sessionId, change) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          const current = idea?.research?.find((r) => r.id === sessionId);
          if (!idea || !current) return s;
          let session = change(current);
          if (session === current) return s;
          let draft: Idea = { ...idea };
          // Stream what they found into the Observatory.
          const update = observatoryUpdate(session);
          if (update) {
            draft = applyInvestigationResult(draft, "researcher", update.result);
            session = { ...session, appliedFindingIds: [...session.appliedFindingIds, ...update.findingIds] };
          }
          if (current.status !== "complete" && session.status === "complete") {
            pushJourney(draft, "investigation", "Research complete", `${session.findings.length} findings from your research team.`, "researcher");
          }
          draft = { ...draft, research: (idea.research ?? []).map((r) => (r.id === sessionId ? session : r)) };
          return { ideas: { ...s.ideas, [ideaId]: draft } };
        }),

      concludeResearch: (ideaId, sessionId, result, apply) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          const session = idea?.research?.find((r) => r.id === sessionId);
          if (!idea || !session) return s;
          let draft: Idea = apply ? applyInvestigationResult(idea, "researcher", result) : { ...idea };
          draft = { ...draft, research: (idea.research ?? []).map((r) => (r.id === sessionId ? markConcluded(r, apply) : r)), updatedAt: now() };
          if (apply) {
            pushJourney(draft, "investigation", "Research wrapped up", "You saw what the research changed and updated your idea.", "researcher");
            if (result.after) pushJourney(draft, "understanding", "Understanding updated", result.after, "researcher");
            if (result.structureUpdate && Object.keys(result.structureUpdate).length)
              pushJourney(draft, "understanding", "Idea reframed", Object.values(result.structureUpdate).join(" · "), "researcher");
            if (result.testedAssumptions?.length)
              pushJourney(draft, "discovery", `${result.testedAssumptions.length} assumption(s) tested`, undefined, "researcher");
          } else {
            pushJourney(draft, "investigation", "Research wrapped up", "You saw what changed and kept your idea as it was.", "researcher");
          }
          return { ideas: { ...s.ideas, [ideaId]: draft } };
        }),

      investigators: {},
      saveInvestigator: (spec) =>
        set((s) => ({ investigators: { ...s.investigators, [spec.id]: { ...spec, updatedAt: now(), createdAt: spec.createdAt || now() } } })),
      deleteInvestigator: (id) =>
        set((s) => {
          const { [id]: _gone, ...rest } = s.investigators;
          void _gone;
          return { investigators: rest };
        }),

      setNextAction: (ideaId, action) =>
        set((s) => {
          const idea = s.ideas[ideaId];
          if (!idea) return s;
          const draft = { ...idea, nextAction: action, status: "decided" as const, updatedAt: now() };
          pushJourney(draft, "decision", "Next action chosen", action);
          return { ideas: { ...s.ideas, [ideaId]: draft } };
        }),
    }),
    {
      name: STORE_KEY,
      // Logged in: your account in Neon. Otherwise (no login set up): this browser.
      storage: (ideaSync?.storage ?? createJSONStorage(() => userScopedStorage(localStorage))) as PersistStorage<Pick<IdeaState, "ideas" | "order" | "investigators">>,
      partialize: (s) => ({ ideas: s.ideas, order: s.order, investigators: s.investigators }),
      // Anything created in the moment before your ideas arrived is kept (and then saved).
      merge: (saved, current) => {
        const p = (saved ?? {}) as Partial<Pick<IdeaState, "ideas" | "order" | "investigators">>;
        const ideas = { ...(p.ideas ?? {}), ...current.ideas };
        const order = [...current.order, ...(p.order ?? []).filter((id) => !current.order.includes(id))].filter((id) => id in ideas);
        // Investigators come back through the same schema they're used with (anything malformed is dropped).
        const saved_ = Object.values(p.investigators ?? {})
          .map(parseInvestigator)
          .filter((x): x is InvestigatorSpec => Boolean(x));
        const investigators = { ...Object.fromEntries(saved_.map((x) => [x.id, x])), ...current.investigators };
        return { ...current, ideas, order, investigators };
      },
      onRehydrateStorage: () => (state, error) => {
        if (typeof window === "undefined") return;
        const loadError = error ? ((error as Error).message || "Couldn't load your ideas.") : null;
        if (state && !error) state.hydrated = true; // synchronous (browser) storage: before anyone subscribes
        // Async (Neon): tell the pages, once the store exists.
        queueMicrotask(() => useIdeaStore.setState({ hydrated: !error, loadError }));
      },
    },
  ),
);

/** Selectors */
export function useIdea(id: string | undefined): Idea | undefined {
  return useIdeaStore((s) => (id ? s.ideas[id] : undefined));
}

export function orderedIdeas(state: IdeaState): Idea[] {
  return state.order.map((id) => state.ideas[id]).filter(Boolean);
}
