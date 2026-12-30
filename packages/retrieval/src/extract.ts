import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

const BLOCKS = new Set(
  "ADDRESS ARTICLE ASIDE BLOCKQUOTE BR DD DIV DL DT FIGCAPTION FIGURE H1 H2 H3 H4 H5 H6 HR LI MAIN OL P PRE SECTION TABLE TD TH TR UL".split(
    " ",
  ),
);
/** Page furniture that would otherwise land in the middle of a sentence. */
const NOISE = "script,style,noscript,template,sup.reference,.mw-editsection,.noprint,[hidden]";

/** Stands for a space in example code until the text is tidy. Python means something by its indents. */
const KEPT = "\uE000";

const readText = (root: Node): string => {
  let out = "";
  const visit = (node: Node, inCode = false) => {
    if (node.nodeType === 3) {
      const text = node.textContent ?? "";
      out += inCode
        ? text.replace(/\t/g, KEPT.repeat(4)).replace(/[^\S\n]/g, KEPT)
        : text.replace(/\s+/g, " ");
    } else {
      const block = BLOCKS.has(node.nodeName.toUpperCase());
      if (block) out += "\n";
      const code = inCode || node.nodeName.toUpperCase() === "PRE";
      for (const child of node.childNodes) visit(child, code);
      if (block) out += "\n";
    }
  };
  visit(root);
  return out
    .split("\n")
    .map((line) => line.replace(/ +/g, " ").trim())
    .filter((line) => line.replaceAll(KEPT, ""))
    .join("\n")
    .replaceAll(KEPT, " ");
};

/** A file that a page links to. */
export interface LinkedFile {
  href: string;
  text: string;
  /** The short line above it, such as the date of an exam. */
  under?: string;
}
const FILE = /^[^?#]+\.(pdf|docx|pptx)([?#]|$)/i;
const filesIn = (root: Element): LinkedFile[] => {
  const found = new Map<string, LinkedFile>();
  let under = "";
  const visit = (node: Element) => {
    const href = node.nodeName.toUpperCase() === "A" ? node.getAttribute("href") : null;
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    if (href && FILE.test(href)) {
      if (!found.has(href)) found.set(href, { href, text, ...(under ? { under } : {}) });
    } else if (
      BLOCKS.has(node.nodeName.toUpperCase()) &&
      text &&
      text.length <= 80 &&
      ![...node.querySelectorAll("a")].some((a) => FILE.test(a.getAttribute("href") ?? ""))
    )
      under = text;
    else for (const child of node.children) visit(child);
  };
  visit(root);
  return [...found.values()];
};

export interface ExtractedPage {
  title: string;
  /** Plain text, one block per line. */
  text: string;
  lang?: string;
  /** Files that the text links to, in its order. */
  files: LinkedFile[];
}

export const extractPage = (html: string): ExtractedPage => {
  const { document } = parseHTML(html);
  const lang = document.documentElement?.getAttribute("lang") ?? undefined;
  for (const node of document.querySelectorAll(NOISE)) node.remove();
  const fallback = document.body ? readText(document.body) : "";
  const everyFile = document.body ? filesIn(document.body) : [];
  const pageTitle = document.title;
  const article = new Readability(document).parse();
  let text = "";
  let files: LinkedFile[] = [];
  if (article?.content) {
    const inner = parseHTML(`<html><body>${article.content}</body></html>`).document;
    text = readText(inner.body);
    // What stays of the page has other addresses: they were completed with that of this app.
    const name = (href: string) => href.split(/[?#]/)[0]!.split("/").at(-1);
    const kept = new Set(filesIn(inner.body).map((x) => name(x.href)));
    files = everyFile.filter((x) => kept.has(name(x.href)));
  }
  return {
    title: article?.title || pageTitle,
    text: text.length > 200 ? text : fallback,
    files: files.length ? files : everyFile,
    ...(lang ? { lang } : {}),
  };
};
