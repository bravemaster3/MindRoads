import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

const BLOCKS = new Set(
  "ADDRESS ARTICLE ASIDE BLOCKQUOTE BR DD DIV DL DT FIGCAPTION FIGURE H1 H2 H3 H4 H5 H6 HR LI MAIN OL P PRE SECTION TABLE TD TH TR UL".split(
    " ",
  ),
);
/** Page furniture that would otherwise land in the middle of a sentence. */
const NOISE = "script,style,noscript,template,sup.reference,.mw-editsection,.noprint,[hidden]";

const readText = (root: Node): string => {
  let out = "";
  const visit = (node: Node) => {
    if (node.nodeType === 3) out += (node.textContent ?? "").replace(/\s+/g, " ");
    else {
      const block = BLOCKS.has(node.nodeName.toUpperCase());
      if (block) out += "\n";
      for (const child of node.childNodes) visit(child);
      if (block) out += "\n";
    }
  };
  visit(root);
  return out
    .split("\n")
    .map((line) => line.replace(/ +/g, " ").trim())
    .filter(Boolean)
    .join("\n");
};

export interface ExtractedPage {
  title: string;
  /** Plain text, one block per line. */
  text: string;
  lang?: string;
}

export const extractPage = (html: string): ExtractedPage => {
  const { document } = parseHTML(html);
  const lang = document.documentElement?.getAttribute("lang") ?? undefined;
  for (const node of document.querySelectorAll(NOISE)) node.remove();
  const fallback = document.body ? readText(document.body) : "";
  const pageTitle = document.title;
  const article = new Readability(document).parse();
  let text = "";
  if (article?.content) {
    const inner = parseHTML(`<html><body>${article.content}</body></html>`).document;
    text = readText(inner.body);
  }
  return {
    title: article?.title || pageTitle,
    text: text.length > 200 ? text : fallback,
    ...(lang ? { lang } : {}),
  };
};
