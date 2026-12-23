import { z } from "zod";
import { Inline } from "./primitives.ts";

/**
 * Phase 0 covers one spec per visual library, enough to prove each renderer in the desktop web
 * views. The remaining types in SPEC 5.2 arrive in Phase 1. Do not add a type here before it has
 * a renderer.
 */
const label = z.string().min(1).max(120);
const key = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const num = z.number().finite();

const ConceptMap = z.strictObject({
  type: z.literal("concept_map"),
  nodes: z.array(z.strictObject({ key, label })).min(2).max(40),
  edges: z.array(z.strictObject({ from: key, to: key, label: label.optional() })).max(80),
});

/** Structured, not raw Mermaid text, so a file cannot smuggle Mermaid directives. */
const Flow = z.strictObject({
  type: z.literal("flow"),
  direction: z.enum(["down", "right"]),
  nodes: z.array(z.strictObject({ key, label })).min(2).max(30),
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

const connected = (v: { nodes: { key: string }[]; edges: { from: string; to: string }[] }) => {
  const keys = new Set(v.nodes.map((n) => n.key));
  return keys.size === v.nodes.length && v.edges.every((e) => keys.has(e.from) && keys.has(e.to));
};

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
  ])
  .superRefine((v, ctx) => {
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
