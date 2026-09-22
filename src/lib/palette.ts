/** Maps semantic token names to concrete colours for inline styling. */
export const TOKENS: Record<string, { base: string; soft: string; ink: string }> = {
  indigo: { base: "#6257D9", soft: "#EAE8FA", ink: "#3A3196" },
  teal: { base: "#3FA7A3", soft: "#E1F0EF", ink: "#276B68" },
  amber: { base: "#E5A84B", soft: "#F8ECD5", ink: "#8A6115" },
  terracotta: { base: "#C9785D", soft: "#F3E3DC", ink: "#8A4A34" },
  coral: { base: "#D96C5F", soft: "#F6DFDB", ink: "#8F3B31" },
  moss: { base: "#648C72", soft: "#E1EAE2", ink: "#3B5744" },
  navy: { base: "#243447", soft: "#E1E5EA", ink: "#17202A" },
  stone: { base: "#B7B0A4", soft: "#E7E3DB", ink: "#5C564C" },
};

export function token(name: string) {
  return TOKENS[name] || TOKENS.navy;
}
