/** Every mood Nex has a hand-cut sprite for (public/nex/<emotion>.webp). */
export const NEX_EMOTIONS = [
  "idle",
  "listen",
  "think",
  "talk",
  "happy",
  "idea",
  "search",
  "sleep",
  "sad",
  "star",
  "confident",
  "calm",
  "nerd",
  "confused",
  "surprised",
  "wink",
  "love",
] as const;

export type NexEmotion = (typeof NEX_EMOTIONS)[number];

export function isNexEmotion(v: unknown): v is NexEmotion {
  return typeof v === "string" && (NEX_EMOTIONS as readonly string[]).includes(v);
}

/** Where the idea is, as far as Nex's face is concerned. */
export interface NexSituation {
  /** Conversations finished so far. */
  ended: number;
  research: "none" | "active" | "done";
  /** Who Nex is suggesting. */
  next: string;
  /** How solid the biggest open question is. */
  state?: string;
}

/**
 * A pose that fits the moment (so Nex isn't always pointing at a lightbulb):
 * cheerful at the start, curious about a big unknown, nerdy while the research
 * runs, proud when it's in, surprised by evidence that pulls both ways.
 */
export function nexPoseFor(s: NexSituation): NexEmotion {
  if (s.ended === 0 && s.research === "none") return "happy";
  if (s.research === "active") return s.next === "researcher" ? "nerd" : "search";
  if (s.research === "done" && s.next === "domain_expert") return "star";
  if (s.state === "contradictory") return "surprised";
  if (s.next === "mentor") return "calm";
  if (s.state === "unknown") return "confused";
  if (s.state === "weak") return "search";
  const rotate: NexEmotion[] = ["wink", "confident", "idea", "happy"];
  return rotate[(s.ended + s.next.length) % rotate.length];
}

/**
 * Nex in the corner, taking notes, reacting a little to the room: laughing
 * along, surprised with you, otherwise busy with the notebook in a few
 * different ways (the same line always gets the same pose).
 */
export function nexNotePose(lastFace: string | undefined, seed: string, waiting = false): NexEmotion {
  if (waiting) return seed.length % 2 ? "think" : "search";
  if (lastFace && /^(laugh|grin|cheer|hype|love|hug|wink|thumbsup|warm)$/.test(lastFace)) return "happy";
  if (lastFace && /^(surprised|amazed)$/.test(lastFace)) return "surprised";
  if (lastFace && /^(confused|doubt|skeptic)$/.test(lastFace)) return "confused";
  const poses: NexEmotion[] = ["nerd", "listen", "think", "nerd", "calm"];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return poses[Math.abs(h) % poses.length];
}
