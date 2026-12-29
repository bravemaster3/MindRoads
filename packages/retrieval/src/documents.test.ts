import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { isDocument, picturesIn, readDocument } from "./documents.ts";
import { extractPage } from "./extract.ts";
import { pdfOf } from "./pdf.sample.ts";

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
  it("shows by its place which lines are options", async () => {
    const question = (n: number) => [
      `${n} What does divider ${n} do?`,
      ">It lowers the voltage",
      "+>It raises it",
      ">Nothing",
    ];
    const { text } = await readDocument(pdfOf([question(1), question(2), question(3)]));
    expect(text.split("\n").slice(0, 4)).toEqual([
      "1 What does divider 1 do?",
      "○ It lowers the voltage",
      "✔ It raises it",
      "○ Nothing",
    ]);
  });
  it("gives its pictures, with the lines around them", async () => {
    const pictures = await picturesIn(
      pdfOf([["1 What is red?", "@", "the left half"], ["2 No picture here"]]),
      (page, box) => Promise.resolve([page.pageNumber, box]),
    );
    expect(pictures).toEqual([
      {
        before: ["1 What is red?"],
        after: ["the left half", "2 No picture here"],
        image: [1, { x: 50, y: 636, width: 200, height: 100 }],
      },
    ]);
    expect(await picturesIn(strToU8("no PDF"), () => Promise.resolve(1))).toEqual([]);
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
