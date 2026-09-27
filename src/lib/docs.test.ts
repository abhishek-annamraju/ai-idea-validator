import { describe, it, expect, vi } from "vitest";
import { deflateRawSync } from "node:zlib";

vi.mock("./ai/claude", () => ({ claudeAvailable: () => false, completeJSON: vi.fn() }));

import { checkAttach, docKind, docsContext, offlineDigest, withAttachments, MAX_DOCS_PER_IDEA, type IdeaDocument } from "./docs";
import { extractDocText, readDocument } from "./docs.server";

/** A one-page PDF saying `text` (hand-built, so no fixtures on disk). */
function pdf(text: string): Buffer {
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

/** A minimal .docx (a zip with one paragraph). */
function docx(text: string): Buffer {
  const files: Record<string, string> = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  };
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, body] of Object.entries(files)) {
    const raw = Buffer.from(body);
    const data = deflateRawSync(raw);
    const n = Buffer.from(name);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(crc32(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22);
    h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
    locals.push(h, n, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(0, 12); c.writeUInt32LE(crc32(raw), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    centrals.push(c, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

describe("reading documents", () => {
  it("knows what it can read", () => {
    expect(docKind("deck.PDF")).toBe("pdf");
    expect(docKind("notes.docx")).toBe("docx");
    expect(docKind("data.csv")).toBe("text");
    expect(docKind("shot.jpeg")).toBe("image");
    expect(docKind("old.doc")).toBeNull();
    expect(docKind("blob", "application/pdf")).toBe("pdf");
  });

  it("extracts text from a PDF, a Word document and plain text", async () => {
    expect((await extractDocText(pdf("Procurement teams wait 9 days for approvals"), "pdf")).text).toMatch(/wait 9 days/);
    expect((await extractDocText(docx("Survey: 62% of buyers use spreadsheets"), "docx")).text).toMatch(/62% of buyers/);
    expect((await extractDocText(Buffer.from("hello, csv"), "text")).text).toBe("hello, csv");
  });

  it("offline, a document still gets an honest digest from its own text", async () => {
    const r = await readDocument({ name: "notes.txt", kind: "text", mediaType: "text/plain", buf: Buffer.from("Our pilot ran for six weeks with small restaurants in Pune. In 2025, 40% of owners said they over-order on quiet nights. They want a daily suggestion, not a dashboard."), idea: "x" });
    expect(r.live).toBe(false);
    expect(r.digest.summary).toMatch(/pilot/);
    expect(r.digest.numbers.join(" ")).toMatch(/40%/);
    expect(offlineDigest("a.png", "image", "").summary).toMatch(/couldn't be read/);
  });
});

describe("limits", () => {
  const f = (name: string, size = 1000) => ({ name, size });
  it("10 per idea, 3 per message, readable types, 4 MB", () => {
    expect(checkAttach([f("a.pdf")], { already: 0, onIdea: 0 }).ok).toBe(true);
    expect(checkAttach([f("a.pdf"), f("b.pdf"), f("c.pdf"), f("d.pdf")], { already: 0, perMessage: true, onIdea: 0 })).toEqual({ ok: false, reason: "Up to 3 documents with one message." });
    expect(checkAttach([f("a.pdf")], { already: 0, perMessage: true, onIdea: MAX_DOCS_PER_IDEA }).ok).toBe(false);
    expect(checkAttach(Array.from({ length: 11 }, (_, i) => f(`${i}.txt`)), { already: 0, onIdea: 0 }).ok).toBe(false);
    expect(checkAttach([f("x.exe")], { already: 0, onIdea: 0 }).ok).toBe(false);
    expect(checkAttach([f("big.pdf", 5 * 1024 * 1024)], { already: 0, onIdea: 0 }).ok).toBe(false);
  });
});

describe("docs in the AI's context", () => {
  const doc: IdeaDocument = { id: "d1", name: "deck.pdf", kind: "pdf", size: 1, status: "ready", pages: 12, via: "idea", addedAt: 1, digest: { summary: "Seed deck for the app", keyPoints: ["Targets mid-size firms"], numbers: ["$2M raise"], relevance: "Claims demand without data" } };
  it("every ready document, labelled, with its figures", () => {
    const c = docsContext([doc, { ...doc, id: "d2", status: "reading", digest: undefined }]);
    expect(c).toContain('[D1] "deck.pdf" (pdf, 12 pages)');
    expect(c).toContain("Figures: $2M raise");
    expect(c).not.toContain("[D2]");
    expect(docsContext([])).toBe("");
  });
  it("a growth idea's documents about what exists today say so", () => {
    const c = docsContext([{ ...doc, via: "existing" }, { ...doc, id: "d2", name: "plan.pdf" }]);
    expect(c).toContain('[D1] "deck.pdf" (pdf, 12 pages): about what exists today');
    expect(c).toContain('[D2] "plan.pdf" (pdf, 12 pages)\n');
  });
  it("a message with attachments tells the persona what just arrived", () => {
    const t = withAttachments("Here's our deck", [{ id: "d1", name: "deck.pdf", kind: "pdf" }], [doc]);
    expect(t).toMatch(/^Here's our deck/);
    expect(t).toContain('"deck.pdf": Seed deck for the app');
    expect(withAttachments("hi", [], [doc])).toBe("hi");
  });
});
