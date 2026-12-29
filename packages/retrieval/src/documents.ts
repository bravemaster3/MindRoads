import { strFromU8, unzipSync } from "fflate";
import type { PDFPageProxy } from "pdfjs-dist";
import { extractPage } from "./extract.ts";

/** Stands before a line that a green mark in a document points at, as in the key of an exam. */
export const RIGHT = "✔";
/** Stands before the other options of such a question. */
export const OPTION = "○";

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
const withoutFurniture = (pages: Line[][]): Line[][] => {
  if (pages.length < 4) return pages;
  const shape = (line: string) =>
    /\p{L}|\d\s*\/\s*\d/u.test(line) ? line.replace(/\d+/g, "#").trim() : "";
  const seen = new Map<string, number>();
  for (const page of pages)
    for (const line of new Set(page.map((x) => shape(x.text))))
      seen.set(line, (seen.get(line) ?? 0) + 1);
  return pages.map((page) =>
    page.filter(({ text }) => !shape(text) || seen.get(shape(text))! < pages.length * 0.6),
  );
};

interface Line {
  text: string;
  /** From the left and from the bottom of its page. */
  x: number;
  y: number;
  /** The height of its letters. */
  size: number;
  right: boolean;
}
const MOST_OPTIONS = 10;
/**
 * The lines of an exam, with each option in one line. Its text alone does not say where an option
 * ends. On the page the options stand further in than the question, with a gap between them, and
 * the second line of an option stands close below the first.
 */
const withOptions = (pages: readonly Line[][]): string[] => {
  const all = pages.flatMap((page, n) => page.map((line) => ({ ...line, page: n })));
  const plain = all.map((x) => (x.right ? `${RIGHT} ${x.text}` : x.text));
  const marks = all.filter((x) => x.right);
  if (marks.length < 3) return plain;
  const same = (a: number, b: number) => Math.abs(a - b) < 2;
  const size = marks.map((x) => x.size).sort((a, b) => a - b)[marks.length >> 1]!;
  // The small letters of a symbol come as lines of their own, and so does the foot of a page.
  const lines = all.filter((x, i) => {
    if (x.right || x.size > size * 0.95) return true;
    const turns = all[i - 1]?.page !== x.page || all[i + 1]?.page !== x.page;
    return x.text.length > 12 && !turns;
  });
  const isOption = lines.map((x) => marks.some((m) => same(m.x, x.x)));
  const gap = (i: number) =>
    lines[i]!.page === lines[i - 1]!.page ? lines[i - 1]!.y - lines[i]!.y : Infinity;
  const gaps = lines
    .flatMap((_, i) => (i > 0 && isOption[i] && isOption[i - 1] ? [gap(i)] : []))
    .filter((x) => x > 0 && x < Infinity)
    .sort((a, b) => a - b);
  // Most gaps are those between two options. Half of that is a line of the same one.
  const between = gaps[Math.floor(gaps.length * 0.6)] ?? 0;
  const found: { text: string; right: boolean; option: boolean }[] = [];
  lines.forEach(({ text, right }, i) => {
    const last = found.at(-1);
    if (last?.option && isOption[i] && isOption[i - 1] && gap(i) < between * 0.6) {
      last.text += `${last.text.endsWith("-") ? "" : " "}${text}`;
      last.right ||= right;
    } else found.push({ text, right, option: isOption[i]! });
  });
  const groups: { right: boolean }[][] = [];
  found.forEach((x, i) => {
    if (!x.option) return;
    if (!found[i - 1]?.option) groups.push([]);
    groups.at(-1)!.push(x);
  });
  const good = groups.filter(
    (g) => g.length > 1 && g.length <= MOST_OPTIONS && g.some((x) => x.right),
  );
  // In another document the options stand where all other words stand too.
  if (good.length < groups.length * 0.8) return plain;
  return found.map((x) => `${x.right ? `${RIGHT} ` : x.option ? `${OPTION} ` : ""}${x.text}`);
};

/** Where the reader of PDF files finds its other half. Only a bundled app has to say so. */
export const pdfWorker = { url: "" };
const openPdf = async (bytes: Uint8Array) => {
  const { getDocument, GlobalWorkerOptions, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (pdfWorker.url) GlobalWorkerOptions.workerSrc = pdfWorker.url;
  // The reader takes the bytes away from whoever gave them.
  return { task: getDocument({ data: bytes.slice(), verbosity: 0 }), OPS };
};
const linesOn = async (page: PDFPageProxy): Promise<Line[]> => {
  const { items } = await page.getTextContent();
  const lines: Line[] = [];
  const empty = (): Line => ({ text: "", x: NaN, y: NaN, size: 0, right: false });
  let line = empty();
  for (const item of items) {
    if (!("str" in item)) continue;
    if (item.str.trim() && Number.isNaN(line.y))
      [line.size, , , , line.x, line.y] = item.transform as Matrix;
    line.text += item.str;
    if (item.hasEOL) {
      lines.push(line);
      line = empty();
    }
  }
  lines.push(line);
  return lines
    .map((x) => ({ ...x, text: x.text.replace(/\s+/g, " ").trim() }))
    .filter((x) => x.text);
};
const readPdf = async (bytes: Uint8Array) => {
  const { task, OPS } = await openPdf(bytes);
  try {
    const file = await task.promise;
    const pages: Line[][] = [];
    for (let n = 1; n <= file.numPages; n += 1) {
      const page = await file.getPage(n);
      const real = await linesOn(page);
      for (const y of await greenMarks(page, OPS)) {
        const near = real.toSorted((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
        if (near && Math.abs(near.y - y) < 16) near.right = true;
      }
      pages.push(real);
      page.cleanup();
    }
    const about = await file.getMetadata().catch(() => null);
    const title: unknown = about && "Title" in about.info ? about.info.Title : "";
    return {
      title: typeof title === "string" ? title.trim() : "",
      text: withOptions(withoutFurniture(pages)).join("\n"),
    };
  } finally {
    await task.destroy();
  }
};

/** A place on a page of a PDF, from its left and its bottom. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** A picture in a PDF, with the lines around it, the nearest first. */
export interface Picture<T> {
  before: string[];
  after: string[];
  image: T;
}
/** Smaller ones are icons, and boxes to tick. */
const SMALLEST = 75;
const AROUND = 14;
const picturesOn = async (page: PDFPageProxy, OPS: Record<string, number>): Promise<Box[]> => {
  const { fnArray, argsArray } = await page.getOperatorList();
  const found: Box[] = [];
  let now: Matrix = [1, 0, 0, 1, 0, 0];
  const before: Matrix[] = [];
  fnArray.forEach((op, i) => {
    const args = argsArray[i] as unknown[];
    if (op === OPS["save"]) before.push(now);
    else if (op === OPS["restore"] || op === OPS["paintFormXObjectEnd"]) now = before.pop() ?? now;
    else if (op === OPS["transform"])
      now = times(now, Array.from(args as ArrayLike<number>) as Matrix);
    else if (op === OPS["paintFormXObjectBegin"]) {
      before.push(now);
      if (args[0]) now = times(now, Array.from(args[0] as ArrayLike<number>) as Matrix);
    } else if (op === OPS["paintImageXObject"] || op === OPS["paintInlineImageXObject"]) {
      // An image fills a square of one by one, wherever that was moved to.
      const xs = [now[4], now[4] + now[0], now[4] + now[2], now[4] + now[0] + now[2]];
      const ys = [now[5], now[5] + now[1], now[5] + now[3], now[5] + now[1] + now[3]];
      const [x, y] = [Math.min(...xs), Math.min(...ys)];
      const [width, height] = [Math.max(...xs) - x, Math.max(...ys) - y];
      if (width >= SMALLEST && height >= SMALLEST) found.push({ x, y, width, height });
    }
  });
  return found;
};
/**
 * The pictures of a PDF, without the ones that stand on every page. "draw" makes an image of one
 * place of a page, because only a browser can do that. Nothing around the picture is in it, so a
 * marked answer beside it stays hidden.
 */
export const picturesIn = async <T>(
  bytes: Uint8Array,
  draw: (page: PDFPageProxy, box: Box) => Promise<T>,
): Promise<Picture<T>[]> => {
  if (!strFromU8(bytes.subarray(0, 1024), true).includes("%PDF-")) return [];
  const { task, OPS } = await openPdf(bytes);
  try {
    const file = await task.promise;
    const pages: { lines: Line[]; boxes: Box[] }[] = [];
    for (let n = 1; n <= file.numPages; n += 1) {
      const page = await file.getPage(n);
      pages.push({ lines: await linesOn(page), boxes: await picturesOn(page, OPS) });
      page.cleanup();
    }
    const nameOf = (b: Box) => [b.x, b.y, b.width, b.height].map(Math.round).join();
    const seen = new Map<string, number>();
    for (const name of pages.flatMap((p) => [...new Set(p.boxes.map(nameOf))]))
      seen.set(name, (seen.get(name) ?? 0) + 1);
    const found: Picture<T>[] = [];
    for (const [i, { lines, boxes }] of pages.entries()) {
      const own = boxes.filter(
        (b) => pages.length < 4 || seen.get(nameOf(b))! < pages.length * 0.6,
      );
      if (own.length === 0) continue;
      const page = await file.getPage(i + 1);
      for (const box of own) {
        const above = (l: Line) => l.y > box.y + box.height / 2;
        const text = (all: readonly Line[]) => all.map((l) => l.text);
        const earlier = [...(pages[i - 1]?.lines ?? []), ...lines.filter(above)];
        const later = [...lines.filter((l) => !above(l)), ...(pages[i + 1]?.lines ?? [])];
        found.push({
          before: text(earlier.slice(-AROUND)).reverse(),
          after: text(later.slice(0, AROUND)),
          image: await draw(page, box),
        });
      }
      page.cleanup();
    }
    return found;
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
