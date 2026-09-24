import { RESEARCHER_BY_ID, type ResearcherId } from "./team";
import type { ResearchEvent, ResearchEventType, ResearchSession } from "./types";

/**
 * Which research events are worth a text. Not every search result: only
 * material changes — a major discovery, a contradiction, a rabbit hole, the
 * top 6 being ready, the investigation finishing — and at most one per step,
 * so the phone never turns into a feed. Each opens straight into the discovery.
 */

export interface ResearchNotification {
  senderId: ResearcherId;
  content: string;
  link: { href: string; label: string };
}

const PRIORITY: ResearchEventType[] = [
  "RESEARCH_COMPLETED",
  "SIGNAL_SCAN_READY",
  "TOP_FINDINGS_READY",
  "RESEARCH_CONTRADICTION_FOUND",
  "RESEARCH_RABBIT_HOLE_FOUND",
  "RESEARCH_FINDING_CREATED",
  "RESEARCH_PATTERN_FOUND",
];

const short = (t: string, n = 120) => (t.length > n ? `${t.slice(0, n - 1).trim()}…` : t);

export function notificationFor(before: ResearchSession, after: ResearchSession): ResearchNotification | null {
  const seen = new Set(before.events.map((e) => e.id));
  const fresh = after.events.filter((e) => !seen.has(e.id) && e.notify);
  if (!fresh.length) return null;
  const e = [...fresh].sort((a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type))[0];
  return build(after, e);
}

function build(s: ResearchSession, e: ResearchEvent): ResearchNotification {
  const base = `/idea/${s.ideaId}/research`;
  const finding = e.findingId ? s.findings.find((f) => f.id === e.findingId) : undefined;
  const who: ResearcherId = finding?.researcherId ?? e.researcherId ?? "problem";
  switch (e.type) {
    case "RESEARCH_COMPLETED": {
      // Finishing again after you asked for more: say what came of it.
      const again = s.events.filter((x) => x.type === "RESEARCH_COMPLETED").length > 1;
      const latest = [...s.findings].sort((a, b) => b.createdAt - a.createdAt)[0];
      if (again && latest) {
        return {
          senderId: latest.researcherId,
          content: `Done with that one 🙂 ${short(latest.statement)}`,
          link: { href: `${base}?f=${latest.id}`, label: "Open it →" },
        };
      }
      return {
        senderId: who,
        content: `We're done: ${s.findings.filter((f) => f.kind !== "lead").length} meaningful findings. Come and ask us anything 🙂`,
        link: { href: `${base}#summary`, label: "See what we found →" },
      };
    }
    case "SIGNAL_SCAN_READY":
      return {
        senderId: "problem",
        content: "The signal scan is in 🛰️ Have a read, and tell us when to keep going. We'll wait for you.",
        link: { href: `${base}#signal-scan`, label: "Read the scan →" },
      };
    case "TOP_FINDINGS_READY":
      return { senderId: "problem", content: "Your research team found something interesting. The top 6 findings are ready 🗂️", link: { href: `${base}#top`, label: "Open the top 6 →" } };
    case "RESEARCH_CONTRADICTION_FOUND":
      return {
        senderId: who,
        content: `We found conflicting evidence${finding?.dimension ? ` about ${finding.dimension.replace(/_/g, " ")}` : ""} ⚖️ Not settling it for you — have a look.`,
        link: { href: `${base}?f=${e.findingId ?? ""}`, label: "See the conflict →" },
      };
    case "RESEARCH_RABBIT_HOLE_FOUND": {
      const rh = s.rabbitHoles[s.rabbitHoles.length - 1];
      return {
        senderId: rh?.researcherId ?? who,
        content: `I stumbled on something that could change the idea: ${short(rh?.title ?? "a rabbit hole")} 🕳️ Want us to dig?`,
        link: { href: `${base}#rabbit-holes`, label: "Decide →" },
      };
    }
    default: {
      const r = RESEARCHER_BY_ID[who];
      if (finding?.kind === "unknown" && finding.answersPriority) {
        return {
          senderId: r.id,
          content: `About what you asked: we can't settle it from here yet${s.webResearch ? "" : " (no live search)"}, but I know exactly what would 🔎`,
          link: { href: `${base}?f=${finding.id}`, label: "Open the discovery →" },
        };
      }
      const lead =
        finding?.kind === "competitor" || finding?.kind === "substitute"
          ? "Found another one 👀"
          : finding?.kind === "dependency"
            ? "Found a dependency you hadn't considered 🧩"
            : finding?.kind === "pattern"
              ? "Found a pattern 🔎"
              : "Found something 🔎";
      return {
        senderId: r.id,
        content: `${lead} ${short(finding?.statement ?? e.text)}`,
        link: { href: `${base}?f=${e.findingId ?? ""}`, label: "Open the discovery →" },
      };
    }
  }
}
