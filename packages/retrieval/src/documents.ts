import { strFromU8, unzipSync } from "fflate";
import type { PDFPageProxy } from "pdfjs-dist";
import { extractPage } from "./extract.ts";

/** Stands before a line that a green mark in a document points at, as in the key of an exam. */
export const RIGHT = "✔";

/** What the file picker offers. The bytes decide what a file really is. */
export const READABLE_FILES = ".pdf,.docx,.pptx,.txt,.md,.html,.htm";
const DOCUMENT = /\.(pdf|docx|pptx)$/i;
export const isDocument = (url: string) =>
  URL.canParse(url) && DOCUMENT.test(new URL(url).pathname);

export class NoDocumentError extends Error {
  override name = "NoDocumentError";
}

const isGreen = (colour: unknown) => {
  const [, r, g, b] = /^#(..)(..)(..)$/.exec(String(colour)) ?? [];
  if (!r) return false;
  const [red, green, blue] = [r, g!, b!].map((x) => parseInt(x, 16)) as [number, number, number];
  return green > 90 && green > red * 1.5 && green > blue * 1.5;
};
type Matrix = [number, number, number, number, number, number];
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

/** The heights at which a page has a small green drawing. Text does not know of them. */
const greenMarks = async (page: PDFPageProxy, OPS: Record<string, number>): Promise<number[]> => {
  const { fnArray, argsArray } = await page.getOperatorList();
  if (!argsArray.some((x: unknown) => Array.isArray(x) && x.some(isGreen))) return [];
  const found: number[] = [];
  let now: { at: Matrix; green: boolean } = { at: [1, 0, 0, 1, 0, 0], green: false };
  const before: (typeof now)[] = [];
  fnArray.forEach((op, i) => {
    const args = argsArray[i] as unknown[];
    if (op === OPS["save"]) before.push(now);
    else if (op === OPS["restore"]) now = before.pop() ?? now;
    else if (op === OPS["transform"])
      now = { ...now, at: times(now.at, Array.from(args as ArrayLike<number>) as Matrix) };
    else if (op === OPS["setFillRGBColor"]) now = { ...now, green: isGreen(args[0]) };
    else if (op === OPS["constructPath"] && now.green) {
      const box = args[2] as ArrayLike<number> | null;
      if (!box) return;
      const y = (x: number, z: number) => now.at[1] * x + now.at[3] * z + now.at[5];
      const [top, end] = [y(box[0]!, box[1]!), y(box[2]!, box[3]!)];
      // A bar or a coloured panel says nothing about one line.
      if (Math.abs(top - end) < 40) found.push((top + end) / 2);
    }
  });
  return found;
};

/** Titles and page numbers that stand on nearly every page. */
const withoutFurniture = (pages: string[][]): string[][] => {
  if (pages.length < 4) return pages;
  const shape = (line: string) =>
    /\p{L}|\d\s*\/\s*\d/u.test(line) ? line.replace(/\d+/g, "#").trim() : "";
  const seen = new Map<string, number>();
  for (const page of pages)
    for (const line of new Set(page.map(shape))) seen.set(line, (seen.get(line) ?? 0) + 1);
  return pages.map((page) =>
    page.filter((line) => !shape(line) || seen.get(shape(line))! < pages.length * 0.6),
  );
};

/** Where the reader of PDF files finds its other half. Only a bundled app has to say so. */
export const pdfWorker = { url: "" };
const readPdf = async (bytes: Uint8Array) => {
  const { getDocument, GlobalWorkerOptions, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (pdfWorker.url) GlobalWorkerOptions.workerSrc = pdfWorker.url;
  // The reader takes the bytes away from whoever gave them.
  const task = getDocument({ data: bytes.slice(), verbosity: 0 });
  try {
    const file = await task.promise;
    const pages: string[][] = [];
    for (let n = 1; n <= file.numPages; n += 1) {
      const page = await file.getPage(n);
      const { items } = await page.getTextContent();
      const lines: { text: string; y: number }[] = [];
      let line = { text: "", y: NaN };
      for (const item of items) {
        if (!("str" in item)) continue;
        if (item.str.trim() && Number.isNaN(line.y)) line.y = item.transform[5] as number;
        line.text += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = { text: "", y: NaN };
        }
      }
      lines.push(line);
      const real = lines
        .map((x) => ({ ...x, text: x.text.replace(/\s+/g, " ").trim() }))
        .filter((x) => x.text);
      const marked = new Set<object>();
      for (const y of await greenMarks(page, OPS)) {
        const near = real.toSorted((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
        if (near && Math.abs(near.y - y) < 16) marked.add(near);
      }
      pages.push(real.map((x) => (marked.has(x) ? `${RIGHT} ${x.text}` : x.text)));
      page.cleanup();
    }
    const about = await file.getMetadata().catch(() => null);
    const title: unknown = about && "Title" in about.info ? about.info.Title : "";
    return {
      title: typeof title === "string" ? title.trim() : "",
      text: withoutFurniture(pages)
        .map((x) => x.join("\n"))
        .join("\n"),
    };
  } finally {
    await task.destroy();
  }
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (xml: string) =>
  xml.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name: string) => {
    const code = hex ? parseInt(String(hex), 16) : number ? Number(number) : NaN;
    if (Number.isNaN(code)) return ENTITIES[name] ?? all;
    return code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
/** Paragraphs of Word ("w") and PowerPoint ("a"). They write text in the same way. */
const paragraphs = (xml: string, x: "w" | "a") =>
  (xml.match(new RegExp(`<${x}:p(?:\\s[^>]*)?>.*?</${x}:p>`, "gs")) ?? [])
    .map((p) =>
      [...p.matchAll(new RegExp(`<${x}:t(?:\\s[^>]*)?>([^<]*)</${x}:t>|<${x}:(tab|br)\\b`, "g"))]
        .map(([, text, gap]) => (gap ? " " : plain(text!)))
        .join("")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");

const LARGEST_PART = 40_000_000;
const readOffice = (bytes: Uint8Array) => {
  const files = unzipSync(bytes, {
    filter: (f) =>
      f.originalSize < LARGEST_PART && /^(word\/document|ppt\/slides\/slide\d+)\.xml$/.test(f.name),
  });
  const word = files["word/document.xml"];
  if (word) return paragraphs(strFromU8(word), "w");
  const number = (name: string) => Number(/\d+/.exec(name)![0]);
  const slides = Object.keys(files).sort((a, b) => number(a) - number(b));
  if (slides.length === 0) throw new NoDocumentError("cannot read this kind of file");
  return slides.map((name) => paragraphs(strFromU8(files[name]!), "a")).join("\n");
};

/** The words of a file. What it is follows from its first bytes, never from its name. */
export const readDocument = async (bytes: Uint8Array): Promise<{ title: string; text: string }> => {
  const start = strFromU8(bytes.subarray(0, 1024), true);
  if (start.includes("%PDF-"))
    return readPdf(bytes).catch((error: unknown) => {
      throw new NoDocumentError(`cannot read this PDF: ${String(error)}`);
    });
  if (start.startsWith("PK")) {
    try {
      return { title: "", text: readOffice(bytes) };
    } catch (error) {
      throw new NoDocumentError(`cannot read this file: ${String(error)}`);
    }
  }
  if (start.includes("\0") && !/^(\xff\xfe|\xfe\xff)/.test(start))
    throw new NoDocumentError("cannot read this kind of file");
  let text: string;
  try {
    const wide = start.startsWith("\xff\xfe")
      ? "utf-16le"
      : start.startsWith("\xfe\xff")
        ? "utf-16be"
        : "utf-8";
    text = new TextDecoder(wide, { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return /^\s*<(!doctype html|html)\b/i.test(text) ? extractPage(text) : { title: "", text };
};
