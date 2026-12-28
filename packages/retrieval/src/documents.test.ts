import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { isDocument, readDocument } from "./documents.ts";
import { extractPage } from "./extract.ts";

/** A small PDF, written by hand. Each page is a list of lines, and "+" gives a line a green tick. */
export const pdfOf = (pages: string[][]): Uint8Array => {
  const parts = ["%PDF-1.4\n"];
  const at: number[] = [];
  const add = (text: string) => {
    at.push(parts.join("").length);
    parts.push(`${at.length} 0 obj\n${text}\nendobj\n`);
  };
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
  );
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((lines, i) => {
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
    );
    const drawn = lines
      .map((line, n) => {
        const y = 760 - n * 24;
        const text = `BT 0 0 0 rg /F 12 Tf 50 ${y} Td (${line.replace(/^\+/, "")}) Tj ET`;
        return line.startsWith("+")
          ? `q 0.2 0.55 0.08 rg 500 ${y - 2} 14 14 re f Q\n${text}`
          : `q 0.6 0.6 0.6 rg 20 ${y - 2} 10 10 re f Q\n${text}`;
      })
      .join("\n");
    add(`<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`);
  });
  const body = parts.join("");
  const table = at.map((x) => `${String(x).padStart(10, "0")} 00000 n \n`).join("");
  return strToU8(
    `${body}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF`,
    true,
  );
};

describe("a PDF", () => {
  it("gives its lines, and the answers that are marked in green", async () => {
    const { text } = await readDocument(
      pdfOf([["1 Which one is a fruit?", "stone", "+apple", "chair"]]),
    );
    expect(text).toBe("1 Which one is a fruit?\nstone\n✔ apple\nchair");
  });
  it("leaves out what stands on every page", async () => {
    const pages = [1, 2, 3, 4, 5].map((n) => [
      `Exam 2026`,
      `Question about ${"abcde"[n]!}`,
      `${n}/5`,
    ]);
    const { text } = await readDocument(pdfOf(pages));
    expect(text).not.toContain("Exam 2026");
    expect(text).not.toContain("3/5");
    expect(text.split("\n")).toHaveLength(5);
  });
  it("that is broken says so", async () => {
    await expect(readDocument(strToU8("%PDF-1.4 and nothing else"))).rejects.toThrow("cannot read");
  });
});

describe("other files", () => {
  it("Word gives its paragraphs, also those in a table", async () => {
    const xml = `<w:document><w:body><w:p w:x="1"><w:r><w:t>Ohm &amp; </w:t></w:r><w:r><w:t xml:space="preserve">Kirchhoff</w:t></w:r></w:p><w:tbl><w:tc><w:p><w:pPr/><w:r><w:t>r&#246;d</w:t><w:tab/><w:t>1</w:t></w:r></w:p></w:tc></w:tbl></w:body></w:document>`;
    const file = zipSync({ "word/document.xml": strToU8(xml), "other.xml": strToU8("<x/>") });
    expect((await readDocument(file)).text).toBe("Ohm & Kirchhoff\nröd 1");
  });
  it("PowerPoint gives its slides in their order", async () => {
    const slide = (text: string) =>
      strToU8(`<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`);
    const file = zipSync({
      "ppt/slides/slide10.xml": slide("ten"),
      "ppt/slides/slide2.xml": slide("two"),
    });
    expect((await readDocument(file)).text).toBe("two\nten");
  });
  it("plain text is read in old encodings too", async () => {
    expect((await readDocument(strToU8("rått kött"))).text).toBe("rått kött");
    expect((await readDocument(new Uint8Array([0x72, 0xe5, 0x74, 0x74]))).text).toBe("rått");
  });
  it("programs and unknown archives are refused", async () => {
    await expect(readDocument(new Uint8Array([0x4d, 0x5a, 0, 0, 3]))).rejects.toThrow(
      "cannot read",
    );
    await expect(readDocument(zipSync({ "a.txt": strToU8("hi") }))).rejects.toThrow("cannot read");
  });
});

it("a page says to which files it links, and what stands above them", () => {
  const filler = "<p>The exam takes one day and has questions with several choices. </p>".repeat(
    12,
  );
  const { files } = extractPage(
    `<html><body><main><h1>Exam</h1>${filler}<h2>Old exams</h2><p>2026-11-26</p><p><a href="/a.pdf">Cases</a></p><p><a href="/b.PDF?v=2">Questions</a></p><p>2026-09-22</p><p><a href="c.docx">Cases</a> <a href="/page">Not a file</a></p></main></body></html>`,
  );
  expect(files).toEqual([
    { href: "/a.pdf", text: "Cases", under: "2026-11-26" },
    { href: "/b.PDF?v=2", text: "Questions", under: "2026-11-26" },
    { href: "c.docx", text: "Cases", under: "2026-09-22" },
  ]);
  expect(isDocument("https://a.org/b.PDF?v=2")).toBe(true);
  expect(isDocument("https://a.org/pdf")).toBe(false);
});
