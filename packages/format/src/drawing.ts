/**
 * The drawing language of the illustration visual: a small, strict part of SVG. The text is parsed
 * into a tree here and the renderer builds elements from that tree, so the text itself never
 * reaches the page. Colours are design tokens only, which keeps drawings correct in dark mode.
 */
export interface DrawingNode {
  name: string;
  attributes: Record<string, string>;
  children: (DrawingNode | string)[];
}
export const MAX_DRAWING_BYTES = 30_000;
const MAX_ELEMENTS = 1000;
const MAX_DEPTH = 20;

const NUMBER = String.raw`-?(?:\d{1,6}(?:\.\d{1,6})?|\.\d{1,6})(?:e-?\d)?`;
const numbers = (separator: string, count = "*") =>
  new RegExp(`^${NUMBER}(?:${separator}${NUMBER})${count}$`);
const ONE = new RegExp(`^${NUMBER}$`);
const LIST = numbers(String.raw`[\s,]+`);
const COLOUR =
  /^(?:none|currentColor|var\(--mr-(?:ink|ink-soft|paper|surface|sunken|rule|accent|line-[1-6])\))$/;
const TRANSFORM = new RegExp(
  String.raw`^(?:(?:translate|rotate|scale)\(\s*${NUMBER}(?:[\s,]+${NUMBER}){0,2}\s*\)\s*)+$`,
);
const PATH = /^[MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]+$/;

const LOOK: Record<string, RegExp> = {
  fill: COLOUR,
  stroke: COLOUR,
  "fill-opacity": ONE,
  "stroke-opacity": ONE,
  opacity: ONE,
  "stroke-width": ONE,
  "stroke-dasharray": LIST,
  "stroke-linecap": /^(?:butt|round|square)$/,
  "stroke-linejoin": /^(?:miter|round|bevel)$/,
  transform: TRANSFORM,
};
const positions = (...names: string[]) => Object.fromEntries(names.map((n) => [n, ONE]));
const FONT = {
  "font-size": ONE,
  "text-anchor": /^(?:start|middle|end)$/,
  "font-weight": /^(?:normal|bold)$/,
};
const TEXT = { ...LOOK, ...FONT, ...positions("x", "y", "dx", "dy") };
const ELEMENTS = new Map<string, Record<string, RegExp>>([
  [
    "svg",
    { viewBox: numbers(String.raw`[\s,]+`, "{3}"), xmlns: /^http:\/\/www\.w3\.org\/2000\/svg$/ },
  ],
  // Text settings on a group apply to the text inside it.
  ["g", { ...LOOK, ...FONT }],
  ["path", { ...LOOK, d: PATH }],
  ["line", { ...LOOK, ...positions("x1", "y1", "x2", "y2") }],
  ["rect", { ...LOOK, ...positions("x", "y", "width", "height", "rx", "ry") }],
  ["circle", { ...LOOK, ...positions("cx", "cy", "r") }],
  ["ellipse", { ...LOOK, ...positions("cx", "cy", "rx", "ry") }],
  ["polyline", { ...LOOK, points: LIST }],
  ["polygon", { ...LOOK, points: LIST }],
  ["text", TEXT],
  ["tspan", TEXT],
]);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (text: string) => {
  if (/&(?!(?:amp|lt|gt|quot|apos);)/.test(text)) throw new Error("unknown character code");
  return text.replace(/&(\w+);/g, (_, name: string) => ENTITIES[name]!);
};

/** Throws an Error that says what is not allowed. */
export const parseDrawing = (source: string): DrawingNode => {
  if (new TextEncoder().encode(source).length > MAX_DRAWING_BYTES)
    throw new Error("the drawing is larger than 30 KB");
  const text = source.trim();
  const TAG = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z][a-zA-Z0-9-]*="[^"<]*")*)\s*(\/?)>/y;
  const open: DrawingNode[] = [];
  let root: DrawingNode | undefined;
  let count = 0;
  let at = 0;
  while (at < text.length) {
    if (root && open.length === 0) throw new Error("nothing may follow the drawing");
    const parent = open.at(-1);
    if (text[at] !== "<") {
      const next = text.indexOf("<", at);
      const words = decode(text.slice(at, next < 0 ? undefined : next));
      at = next < 0 ? text.length : next;
      if (!words.trim()) continue;
      if (parent?.name !== "text" && parent?.name !== "tspan")
        throw new Error("words are only allowed in text");
      parent.children.push(words);
      continue;
    }
    TAG.lastIndex = at;
    const match = TAG.exec(text);
    if (!match) throw new Error(`not allowed: ${text.slice(at, at + 30)}`);
    at = TAG.lastIndex;
    const [, closing, name, attributes, empty] = match as unknown as [
      string,
      string,
      string,
      string,
      string,
    ];
    if (closing) {
      if (attributes || empty || open.pop()?.name !== name)
        throw new Error(`</${name}> is misplaced`);
      continue;
    }
    const rules = ELEMENTS.get(name);
    if (!rules) throw new Error(`<${name}> is not allowed`);
    if ((name === "svg") !== !parent) throw new Error("a drawing is one svg element");
    if ((parent?.name === "text" || parent?.name === "tspan") !== (name === "tspan"))
      throw new Error(`<${name}> is misplaced`);
    count += 1;
    if (count > MAX_ELEMENTS) throw new Error("the drawing has too many elements");
    if (open.length >= MAX_DEPTH) throw new Error("the drawing is nested too deeply");
    const node: DrawingNode = { name, attributes: {}, children: [] };
    for (const [, key, value] of attributes.matchAll(/([a-zA-Z][a-zA-Z0-9-]*)="([^"]*)"/g)) {
      const rule = Object.hasOwn(rules, key!) ? rules[key!] : undefined;
      if (!rule) throw new Error(`${key} is not allowed on <${name}>`);
      if (Object.hasOwn(node.attributes, key!)) throw new Error(`${key} occurs twice`);
      if (!rule.test(value!)) throw new Error(`${key}="${value!.slice(0, 40)}" is not allowed`);
      node.attributes[key!] = value!;
    }
    if (parent) parent.children.push(node);
    else {
      if (!node.attributes["viewBox"]) throw new Error("the drawing needs a viewBox");
      root = node;
    }
    if (!empty) open.push(node);
  }
  if (!root || open.length) throw new Error("the drawing is not complete");
  return root;
};
