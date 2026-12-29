import { isPassage, MOST_PICKED, wholeWords, wordAt } from "@mindroads/format";

/** What a reader of a lesson points at, with a mouse or a finger. */
export interface Spot {
  /** One word, or everything that is selected. */
  word: string;
  /** The expressions around a word, the longest first. */
  around: string[];
  sentence: string;
  /** Too long for a dictionary. */
  passage: boolean;
  /** Where a box can go, on the page and not on the screen. */
  left: number;
  top: number;
  above: boolean;
  /** The lower end of the words, on the page. */
  bottom: number;
}
const HEIGHT = 300;
const WIDTH = 352;

export const placeFor = (rect: DOMRect): Pick<Spot, "left" | "top" | "above" | "bottom"> => {
  const above = rect.bottom + HEIGHT > window.innerHeight && rect.top > HEIGHT;
  const wide = document.documentElement.clientWidth;
  return {
    left: Math.max(12, Math.min(rect.left, wide - Math.min(WIDTH, wide - 24) - 12)),
    top: window.scrollY + (above ? rect.top - 8 : rect.bottom + 8),
    above,
    bottom: window.scrollY + rect.bottom,
  };
};

/** These do something of their own when they are clicked, or are no words of the language. */
const NOT_WORDS =
  "a, button, input, textarea, select, label, summary, svg, code, pre, .katex, [contenteditable]";
const BLOCK = "p, li, td, th, dt, dd, figcaption, h1, h2, h3, h4, blockquote, div";

const caretAt = (x: number, y: number): { node: Node; offset: number } | null => {
  const page = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const spot = page.caretPositionFromPoint?.(x, y);
  if (spot) return { node: spot.offsetNode, offset: spot.offset };
  // Older WebKit has only this one.
  const range = page.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
};

/** Shows which word was meant. Null takes the mark away. */
export const mark = (range: Range | null) => {
  if (!("highlights" in CSS)) return;
  if (range) CSS.highlights.set("mr-word", new Highlight(range));
  else CSS.highlights.delete("mr-word");
};

/** What is selected in a lesson, in whole words. */
export const picked = (language: string): Spot | null => {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const start = range.startContainer.parentElement;
  if (!start?.closest("article.mr-step") || start.closest(NOT_WORDS)) return null;
  const before =
    range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.textContent!.slice(0, range.startOffset)
      : "";
  const after =
    range.endContainer.nodeType === Node.TEXT_NODE
      ? range.endContainer.textContent!.slice(range.endOffset)
      : "";
  const text = wholeWords(before, selection.toString(), after);
  if (!/\p{L}/u.test(text)) return null;
  const passage = isPassage(text);
  const around = start.closest(BLOCK)?.textContent.replace(/\s+/g, " ") ?? text;
  const at = passage || text.length > MOST_PICKED ? -1 : around.indexOf(text);
  const sentence = at < 0 ? text : (wordAt(around, at, language)?.sentence ?? text);
  return {
    word: text,
    around: [],
    sentence: sentence.includes(text) ? sentence : text,
    passage,
    ...placeFor(range.getBoundingClientRect()),
  };
};

/** The word under the pointer. */
export const pointed = (e: MouseEvent, language: string): Spot | null => {
  const { target } = e;
  if (!(target instanceof Element)) return null;
  if (!target.closest("article.mr-step") || target.closest(NOT_WORDS)) return null;
  const caret = caretAt(e.clientX, e.clientY);
  const block = target.closest(BLOCK);
  if (!caret || caret.node.nodeType !== Node.TEXT_NODE || !block?.contains(caret.node)) return null;
  // The words of the block as they are read, without marks and formulas between them.
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const pieces: { node: Node; at: number }[] = [];
  let text = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node !== caret.node && node.parentElement?.closest(NOT_WORDS)) continue;
    pieces.push({ node, at: text.length });
    text += node.textContent ?? "";
  }
  const start = pieces.find((p) => p.node === caret.node);
  const word = start && wordAt(text, start.at + caret.offset, language);
  if (!word) return null;
  const range = document.createRange();
  const point = (at: number, end: boolean) => {
    const piece = pieces.findLast((p) => (end ? p.at < at : p.at <= at))!;
    return [piece.node, at - piece.at] as const;
  };
  range.setStart(...point(word.from, false));
  range.setEnd(...point(word.to, true));
  // A click beside the text finds the nearest word, and nobody meant that one.
  const near = 3;
  const hit = [...range.getClientRects()].find(
    (r) =>
      e.clientX >= r.left - near &&
      e.clientX <= r.right + near &&
      e.clientY >= r.top - near &&
      e.clientY <= r.bottom + near,
  );
  if (!hit) return null;
  mark(range);
  return {
    word: word.expressions.at(-1)!,
    around: word.expressions.slice(0, -1),
    sentence: word.sentence,
    passage: false,
    ...placeFor(hit),
  };
};
