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
