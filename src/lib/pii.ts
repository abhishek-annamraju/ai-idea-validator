/**
 * PIIProtection layer.
 *
 * A lightweight, dependency-free detector/redactor used everywhere user text
 * crosses a boundary: before persistence, before it is sent to an external
 * model/research query, and when displaying warnings. It is deliberately
 * conservative — better a visible warning than silent leakage — and it never
 * mutates the user's own view of their own text unless asked to redact.
 */

export type PiiKind =
  | "email"
  | "phone"
  | "credit_card"
  | "ssn"
  | "api_key"
  | "password"
  | "ip_address"
  | "street_address";

export interface PiiMatch {
  kind: PiiKind;
  value: string;
  index: number;
}

export const PII_LABELS: Record<PiiKind, string> = {
  email: "email address",
  phone: "phone number",
  credit_card: "financial account number",
  ssn: "government ID",
  api_key: "API key / credential",
  password: "password / credential",
  ip_address: "IP address",
  street_address: "street address",
};

const PLACEHOLDERS: Record<PiiKind, string> = {
  email: "[redacted email]",
  phone: "[redacted phone]",
  credit_card: "[redacted account]",
  ssn: "[redacted id]",
  api_key: "[redacted credential]",
  password: "[redacted credential]",
  ip_address: "[redacted ip]",
  street_address: "[redacted address]",
};

// Ordered so more specific/dangerous patterns win.
const PATTERNS: { kind: PiiKind; re: RegExp }[] = [
  {
    kind: "api_key",
    re: /\b(?:sk|pk|rk|api|key|token|secret|bearer)[-_]?[A-Za-z0-9]{16,}\b/gi,
  },
  {
    kind: "password",
    re: /\b(?:password|passwd|pwd|passphrase)\s*[:=]\s*\S+/gi,
  },
  { kind: "email", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  {
    kind: "credit_card",
    re: /\b(?:\d[ -]?){13,16}\b/g,
  },
  { kind: "ssn", re: /\b\d{3}-\d{2}-\d{4}\b/g },
  {
    kind: "ip_address",
    re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  },
  {
    kind: "phone",
    re: /(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}(?!\d)/g,
  },
  {
    kind: "street_address",
    re: /\b\d{1,5}\s+(?:[A-Z][a-z]+\s){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way)\b\.?/g,
  },
];

/** Detect PII occurrences. Non-mutating. */
export function detectPii(text: string): PiiMatch[] {
  if (!text) return [];
  const matches: PiiMatch[] = [];
  const claimed: [number, number][] = [];
  for (const { kind, re } of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      // Skip overlaps with an already-claimed (more specific) match.
      if (claimed.some(([s, e]) => start < e && end > s)) continue;
      claimed.push([start, end]);
      matches.push({ kind, value: m[0], index: start });
    }
  }
  return matches.sort((a, b) => a.index - b.index);
}

/** Redact all detected PII, returning the safe text and what was removed. */
export function redactPii(text: string): {
  redacted: string;
  found: PiiMatch[];
} {
  const found = detectPii(text);
  if (found.length === 0) return { redacted: text, found };
  // Replace from the end to keep indices valid.
  let out = text;
  for (const match of [...found].sort((a, b) => b.index - a.index)) {
    out =
      out.slice(0, match.index) +
      PLACEHOLDERS[match.kind] +
      out.slice(match.index + match.value.length);
  }
  return { redacted: out, found };
}

/** A distinct, human summary of PII kinds found (for warnings). */
export function summarizePii(found: PiiMatch[]): string[] {
  const kinds = new Set(found.map((f) => f.kind));
  return [...kinds].map((k) => PII_LABELS[k]);
}

/**
 * Prepare user text for an EXTERNAL boundary (model / web search).
 * Always redacts; PII must not be sent to third-party research systems.
 */
export function sanitizeForExternal(text: string): {
  safe: string;
  removed: string[];
} {
  const { redacted, found } = redactPii(text);
  return { safe: redacted, removed: summarizePii(found) };
}
