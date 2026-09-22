import { describe, it, expect } from "vitest";
import { detectPii, redactPii, sanitizeForExternal, summarizePii } from "./pii";

describe("PII protection", () => {
  it("detects an email address", () => {
    const found = detectPii("reach me at jane.doe@example.com please");
    expect(found.some((f) => f.kind === "email")).toBe(true);
  });

  it("detects API keys and passwords", () => {
    const found = detectPii("my key is sk-ABCDEF0123456789ABCD and password=hunter2");
    const kinds = found.map((f) => f.kind);
    expect(kinds).toContain("api_key");
    expect(kinds).toContain("password");
  });

  it("redacts detected PII from text", () => {
    const { redacted, found } = redactPii("call 415-555-2671 or email a@b.com");
    expect(found.length).toBeGreaterThanOrEqual(2);
    expect(redacted).not.toContain("415-555-2671");
    expect(redacted).not.toContain("a@b.com");
    expect(redacted).toContain("[redacted");
  });

  it("leaves clean text untouched", () => {
    const clean = "An AI procurement assistant for small manufacturers";
    expect(redactPii(clean).redacted).toBe(clean);
    expect(detectPii(clean)).toHaveLength(0);
  });

  it("sanitizeForExternal strips PII before an external boundary", () => {
    const { safe, removed } = sanitizeForExternal("SSN 123-45-6789 in here");
    expect(safe).not.toContain("123-45-6789");
    expect(removed).toContain("government ID");
  });

  it("summarizes distinct kinds", () => {
    const found = detectPii("a@b.com and c@d.com");
    expect(summarizePii(found)).toEqual(["email address"]);
  });
});
