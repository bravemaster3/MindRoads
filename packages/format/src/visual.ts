import { z } from "zod";
import { parseDrawing } from "./drawing.ts";
import { isReservedName, parseExpression } from "./expression.ts";
import { isBlackKey, midiOf, Note } from "./notes.ts";
import { HttpsUrl, Inline } from "./primitives.ts";

/**
 * One small, declarative spec per visual type (SPEC 5.2). Do not add a type before it has a
 * renderer: "simulation" has none yet.
 */
const label = z.string().min(1).max(120);
const key = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const num = z.number().finite();
/** Opens when the reader chooses the node. */
const detail = Inline.max(600).optional();

const ConceptMap = z.strictObject({
  type: z.literal("concept_map"),
  nodes: z.array(z.strictObject({ key, label, detail })).min(2).max(40),
  edges: z.array(z.strictObject({ from: key, to: key, label: label.optional() })).max(80),
});

/** Structured, not raw Mermaid text, so a file cannot smuggle Mermaid directives. */
const Flow = z.strictObject({
  type: z.literal("flow"),
  direction: z.enum(["down", "right"]),
  nodes: z.array(z.strictObject({ key, label, detail })).min(2).max(30),
  edges: z.array(z.strictObject({ from: key, to: key, label: label.optional() })).max(60),
});

const Chart = z.strictObject({
  type: z.literal("chart"),
  mark: z.enum(["bar", "line", "point"]),
  xLabel: label,
  yLabel: label,
  points: z
    .array(z.strictObject({ x: z.union([num, label]), y: num }))
    .min(1)
    .max(500),
});

const Geometry = z.strictObject({
  type: z.literal("geometry"),
  bounds: z.tuple([num, num, num, num]),
  points: z.array(z.strictObject({ key, label, x: num, y: num, movable: z.boolean() })).max(30),
  shapes: z
    .array(
      z.discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("segment"), from: key, to: key }),
        z.strictObject({ kind: z.literal("line"), from: key, to: key }),
        z.strictObject({ kind: z.literal("circle"), centre: key, through: key }),
        z.strictObject({ kind: z.literal("polygon"), corners: z.array(key).min(3).max(12) }),
      ]),
    )
    .max(40),
});

const Formula = z.strictObject({ type: z.literal("formula"), tex: z.string().min(1).max(4000) });
const Music = z.strictObject({ type: z.literal("music"), abc: z.string().min(1).max(8000) });
const Molecule = z.strictObject({
  type: z.literal("molecule"),
  smiles: z.string().regex(/^[A-Za-z0-9@+\-[\]()=#$:/\\.%*]{1,400}$/),
});
const Code = z.strictObject({
  type: z.literal("code"),
  language: z.string().regex(/^[a-z0-9+#-]{1,20}$/),
  source: z.string().max(20_000),
});
const PlaceMap = z.strictObject({
  type: z.literal("map"),
  places: z
    .array(z.strictObject({ label, lon: num.min(-180).max(180), lat: num.min(-90).max(90) }))
    .min(1)
    .max(100),
});
const CompareTable = z.strictObject({
  type: z.literal("compare_table"),
  columns: z.array(label).min(2).max(6),
  rows: z.array(z.array(Inline)).min(1).max(20),
});

const MindMap = z.strictObject({
  type: z.literal("mindmap"),
  /** A tree: exactly one node has no parent, and a parent comes before its children. */
  nodes: z
    .array(z.strictObject({ key, label, parent: key.optional(), detail }))
    .min(2)
    .max(40),
});
const Sequence = z.strictObject({
  type: z.literal("sequence"),
  actors: z.array(z.strictObject({ key, label })).min(2).max(6),
  messages: z
    .array(z.strictObject({ from: key, to: key, label, reply: z.boolean() }))
    .min(1)
    .max(30),
});
const Timeline = z.strictObject({
  type: z.literal("timeline"),
  events: z
    .array(z.strictObject({ when: label, title: label, detail: Inline.optional() }))
    .min(2)
    .max(30),
});
const range = z.tuple([num, num]);
const Plot = z.strictObject({
  type: z.literal("plot"),
  xLabel: label,
  yLabel: label,
  x: range,
  y: range,
  /** Formulas in x and the slider keys. See expression.ts. */
  curves: z
    .array(z.strictObject({ label, formula: z.string().min(1).max(200) }))
    .min(1)
    .max(4),
  sliders: z
    .array(z.strictObject({ key, label, min: num, max: num, step: num.positive(), value: num }))
    .max(3),
});
const finger = z.int().min(1).max(5);
const Keyboard = z.strictObject({
  type: z.literal("keyboard"),
  from: Note,
  to: Note,
  pressed: z.array(z.strictObject({ note: Note, finger: finger.optional() })).max(20),
});
const Fretboard = z.strictObject({
  type: z.literal("fretboard"),
  /** Open strings as the player sees them on a chord chart, lowest first. */
  strings: z.array(Note).min(3).max(8),
  firstFret: z.int().min(1).max(20),
  frets: z.int().min(3).max(12),
  /** String numbers count from 0 in the order above. Fret 0 is an open string. */
  dots: z
    .array(
      z.strictObject({ string: z.int().min(0), fret: z.int().min(0), finger: finger.optional() }),
    )
    .max(40),
  muted: z.array(z.int().min(0)).max(8),
});
const Illustration = z.strictObject({
  type: z.literal("illustration"),
  svg: z.string().max(30_000),
});

/** Bytes that a base64 text stands for. */
const decodedSize = (data: string) =>
  (data.length / 4) * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
const Image = z.strictObject({
  type: z.literal("image"),
  author: label,
  licence: label,
  from: z.discriminatedUnion("kind", [
    /** Shown as a link with its credit, because renderers never use the network. */
    z.strictObject({
      kind: z.literal("commons"),
      page: HttpsUrl.refine(
        (url) => url.startsWith("https://commons.wikimedia.org/wiki/File:"),
        "must be a file page on Wikimedia Commons",
      ),
    }),
    z.strictObject({
      kind: z.literal("embedded"),
      format: z.enum(["webp", "avif"]),
      data: z
        .base64()
        .min(20)
        .refine((data) => decodedSize(data) <= 60_000, "an image has at most 60 KB"),
    }),
  ]),
});
/** The first bytes must say what the format says, so nothing else hides in an image. */
const isImage = (format: "webp" | "avif", data: string) => {
  const head = atob(data.slice(0, 16));
  return format === "webp"
    ? head.startsWith("RIFF") && head.slice(8, 12) === "WEBP"
    : head.slice(4, 12) === "ftypavif";
};

const connected = (v: { nodes: { key: string }[]; edges: { from: string; to: string }[] }) => {
  const keys = new Set(v.nodes.map((n) => n.key));
  return keys.size === v.nodes.length && v.edges.every((e) => keys.has(e.from) && keys.has(e.to));
};

/** The kinds that a writing model may draw, each by itself, so the request can be small. */
export const drawable = {
  concept_map: ConceptMap,
  flow: Flow,
  mindmap: MindMap,
  sequence: Sequence,
  timeline: Timeline,
  compare_table: CompareTable,
  code: Code,
  formula: Formula,
  plot: Plot,
  keyboard: Keyboard,
  fretboard: Fretboard,
  music: Music,
};
export type Drawable = keyof typeof drawable;

export const Visual = z
  .discriminatedUnion("type", [
    ConceptMap,
    Flow,
    Chart,
    Geometry,
    Formula,
    Music,
    Molecule,
    Code,
    PlaceMap,
    CompareTable,
    MindMap,
    Sequence,
    Timeline,
    Plot,
    Keyboard,
    Fretboard,
    Illustration,
    Image,
  ])
  .superRefine((v, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (v.type === "mindmap") {
      const known = new Set<string>();
      v.nodes.forEach((n, i) => {
        if (known.has(n.key)) fail("node keys must be unique");
        if (i === 0 ? n.parent !== undefined : !known.has(n.parent ?? ""))
          fail("the first node is the centre, and every other node follows its parent");
        known.add(n.key);
      });
    }
    if (v.type === "sequence") {
      const actors = new Set(v.actors.map((a) => a.key));
      if (actors.size !== v.actors.length) fail("actor keys must be unique");
      if (v.messages.some((m) => !actors.has(m.from) || !actors.has(m.to)))
        fail("a message uses an actor that does not exist");
    }
    if (v.type === "plot") {
      if (v.x[0] >= v.x[1] || v.y[0] >= v.y[1]) fail("a range goes from low to high");
      const names = v.sliders.map((s) => s.key);
      if (new Set(names).size !== names.length || names.some(isReservedName))
        fail("slider keys must be unique and not a name that formulas already use");
      if (v.sliders.some((s) => s.min >= s.max || s.value < s.min || s.value > s.max))
        fail("a slider needs a value between its limits");
      for (const { formula } of v.curves)
        try {
          parseExpression(formula, names);
        } catch (error) {
          fail(error instanceof Error ? error.message : String(error));
        }
    }
    if (v.type === "keyboard") {
      const [low, high] = [midiOf(v.from), midiOf(v.to)];
      if (isBlackKey(low) || isBlackKey(high)) fail("a keyboard starts and ends with a white key");
      if (high - low < 4 || high - low > 48) fail("a keyboard shows between 5 and 49 keys");
      const pressed = v.pressed.map((p) => midiOf(p.note));
      if (pressed.some((p) => p < low || p > high)) fail("a pressed key is outside the keyboard");
      if (new Set(pressed).size !== pressed.length) fail("a key is pressed twice");
    }
    if (v.type === "fretboard") {
      const last = v.firstFret + v.frets - 1;
      if (
        v.dots.some((d) => d.string >= v.strings.length) ||
        v.muted.some((s) => s >= v.strings.length)
      )
        fail("a string does not exist");
      if (v.dots.some((d) => d.fret !== 0 && (d.fret < v.firstFret || d.fret > last)))
        fail("a dot is outside the shown frets");
      if (v.dots.some((d) => v.muted.includes(d.string))) fail("a muted string cannot have a dot");
    }
    if (v.type === "illustration")
      try {
        parseDrawing(v.svg);
      } catch (error) {
        fail(error instanceof Error ? error.message : String(error));
      }
    if (v.type === "image" && v.from.kind === "embedded" && !isImage(v.from.format, v.from.data))
      fail("the data is not an image of that format");
    if ((v.type === "concept_map" || v.type === "flow") && !connected(v))
      ctx.addIssue({ code: "custom", message: "node keys must be unique and edges must use them" });
    if (v.type === "compare_table" && v.rows.some((r) => r.length !== v.columns.length))
      ctx.addIssue({ code: "custom", message: "every row needs one cell per column" });
    if (v.type === "geometry") {
      const keys = new Set(v.points.map((p) => p.key));
      const used = v.shapes.flatMap((s) =>
        s.kind === "polygon"
          ? s.corners
          : s.kind === "circle"
            ? [s.centre, s.through]
            : [s.from, s.to],
      );
      if (keys.size !== v.points.length || used.some((k) => !keys.has(k)))
        ctx.addIssue({ code: "custom", message: "shapes must use existing, unique points" });
    }
  });
export type Visual = z.infer<typeof Visual>;
export type VisualType = Visual["type"];
