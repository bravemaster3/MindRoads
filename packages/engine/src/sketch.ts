import type { Visual } from "@mindroads/format";
import { z } from "zod";

/**
 * A picture of things that have a place, a shape or a size: a station in a district, a zone on a
 * grid of pixels, a buffer around a road. The model says what lies where. Code draws it, finds
 * room for the names and checks what the model says about it. The result is an illustration, so
 * the format does not know this kind.
 */
const LARGEST = 16;
const place = z.number().min(0).max(LARGEST);
const spot = z.tuple([place, place]);
const name = z
  .string()
  .min(1)
  .max(28)
  // "zone_ville" is a name for a program, not for a reader.
  .transform((x) => x.replace(/(?<=\p{L})_(?=\p{L}|\d)/gu, " "));

export const Sketch = z.strictObject({
  type: z.literal("sketch"),
  /** Written first, so that the model thinks before it gives numbers. */
  plan: z.string().min(10).max(400),
  width: z.int().min(4).max(LARGEST),
  height: z.int().min(3).max(12),
  grid: z
    .array(z.array(z.string().max(6)).min(2).max(12))
    .max(10)
    // Some models fill it with nothing, because it is there.
    .transform((rows) => (rows.flat().some((x) => x.trim()) ? rows : [])),
  areas: z.array(z.strictObject({ label: name, corners: z.array(spot).min(3).max(10) })).max(6),
  circles: z
    .array(z.strictObject({ label: name, centre: spot, radius: z.number().min(0.2).max(8) }))
    .max(4),
  lines: z
    .array(z.strictObject({ label: name, points: z.array(spot).min(2).max(8), arrow: z.boolean() }))
    .max(6),
  points: z.array(z.strictObject({ label: name, at: spot })).max(10),
  relations: z
    .array(z.strictObject({ a: name, is: z.enum(["inside", "outside", "overlaps"]), b: name }))
    .max(8),
});
export type Sketch = z.infer<typeof Sketch>;
/**
 * The same with a grid that must have values. As a part of the sketch that may be empty, models
 * left it empty and drew three circles with the names of pixels.
 */
export const Cells = Sketch.omit({ circles: true, lines: true, width: true, height: true }).extend({
  type: z.literal("cells"),
  grid: z
    .array(z.array(z.string().min(1).max(6)).min(4).max(10))
    .min(3)
    .max(8),
});
export const sketchOf = (x: Sketch | z.infer<typeof Cells>): Sketch =>
  x.type === "sketch" ? x : { ...x, type: "sketch", width: 4, height: 3, circles: [], lines: [] };
/** What a writer that asks for a sketch really wants to see. */
export const isAboutCells = (shows: string) =>
  /pixel|p[ií]xel|raster|\bgrid|\bgrille|cuadr[ií]cula|\bgitter/i.test(shows);
type Spot = [number, number];

interface Shape {
  label: string;
  corners: Spot[];
  closed: boolean;
}
const round = ([x, y]: Spot, radius: number): Spot[] =>
  Array.from({ length: 48 }, (_, i) => {
    const angle = (i / 48) * 2 * Math.PI;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });
const shapesOf = (s: Sketch): Shape[] => [
  ...s.areas.map((x) => ({ label: x.label, corners: x.corners, closed: true })),
  ...s.circles.map((x) => ({ label: x.label, corners: round(x.centre, x.radius), closed: true })),
  ...s.lines.map((x) => ({ label: x.label, corners: x.points, closed: false })),
  ...s.points.map((x) => ({ label: x.label, corners: [x.at], closed: false })),
];
const sidesOf = ({ corners, closed }: Shape): [Spot, Spot][] =>
  corners.flatMap((from, i): [Spot, Spot][] => {
    const to = corners[i + 1] ?? (closed ? corners[0] : undefined);
    return to ? [[from, to]] : [];
  });

/** Which side of a line a point is on. Zero is on it. */
const side = ([ax, ay]: Spot, [bx, by]: Spot, [x, y]: Spot) => {
  const turn = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  return Math.abs(turn) < 1e-9 ? 0 : Math.sign(turn);
};
const crosses = ([a, b]: [Spot, Spot], [c, d]: [Spot, Spot]) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const isOnEdge = (p: Spot, shape: Shape) =>
  sidesOf(shape).some(
    ([a, b]) =>
      side(a, b, p) === 0 && (p[0] - a[0]) * (p[0] - b[0]) + (p[1] - a[1]) * (p[1] - b[1]) <= 1e-9,
  );
const isWithin = ([x, y]: Spot, shape: Shape) =>
  shape.closed &&
  sidesOf(shape).filter(
    ([[ax, ay], [bx, by]]) => ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax,
  ).length %
    2 ===
    1;
/** How one shape really lies to another. Touching from the outside is still outside. */
const relationOf = (a: Shape, b: Shape): Sketch["relations"][number]["is"] => {
  const cut = sidesOf(a).some((x) => sidesOf(b).some((y) => crosses(x, y)));
  if (!cut && a.corners.every((p) => isWithin(p, b) || isOnEdge(p, b))) return "inside";
  const meets = (x: Shape, y: Shape) => x.corners.some((p) => isWithin(p, y) && !isOnEdge(p, y));
  return cut || meets(a, b) || meets(b, a) ? "overlaps" : "outside";
};
const sizeOf = ({ corners }: Shape) =>
  Math.abs(
    corners.reduce((sum, [x, y], i) => {
      const [nx, ny] = corners[(i + 1) % corners.length]!;
      return sum + x * ny - nx * y;
    }, 0),
  ) / 2;

const frameOf = ({ grid, width, height }: Sketch) =>
  // One square for each value, so a grid says itself how large the picture is.
  grid.length ? { width: grid[0]!.length, height: grid.length } : { width, height };

/** In words that the model can act on. */
export const sketchProblems = (s: Sketch): string[] => {
  const { width, height } = frameOf(s);
  const shapes = shapesOf(s);
  const labels = shapes.map((x) => x.label);
  const byName = new Map(shapes.map((x) => [x.label, x]));
  return [
    ...(s.grid.some((row) => row.length !== width)
      ? ["every row of grid needs as many cells"]
      : []),
    ...(shapes.length + (s.grid.length ? 2 : 0) < 2 ? ["the sketch is nearly empty"] : []),
    ...(new Set(labels).size < labels.length ? ["two things have the same label"] : []),
    ...shapes.flatMap((x) =>
      x.corners.some(([a, b]) => a < 0 || b < 0 || a > width || b > height)
        ? [`"${x.label}" leaves the picture, which goes from 0 to ${width} and from 0 to ${height}`]
        : [],
    ),
    ...s.areas.flatMap((x) => {
      const shape = byName.get(x.label)!;
      // A figure of eight has an area of almost nothing, and is a good example of a mistake.
      const knotted = sidesOf(shape).some((a) => sidesOf(shape).some((b) => crosses(a, b)));
      return sizeOf(shape) < 0.2 && !knotted ? [`the area "${x.label}" has no surface`] : [];
    }),
    ...s.relations.flatMap(({ a, is, b }) => {
      const [one, other] = [byName.get(a), byName.get(b)];
      if (!one || !other) return [`a relation names "${one ? b : a}", which is not in the sketch`];
      const real = relationOf(one, other);
      if (real === is) return [];
      return [`"${a}" should be ${is} "${b}", but with these numbers it is ${real}. Move it`];
    }),
  ];
};

/** The program chooses the colours, so words about them are mostly wrong. */
export const namesColour = (text: string) =>
  /(?<!\p{L})(?:red|blue|green|orange|purple|yellow|rouges?|bleue?s?|verte?s?|violet(?:te)?s?|jaunes?|roj[oa]s?|azul(?:es)?|verdes?|amarill[oa]s?|rote[nrs]?|blaue?[nrs]?|grüne?[nrs]?|gelbe?[nrs]?)(?!\p{L})/iu.test(
    text,
  );

const WIDE = 480;
const EDGE = 30;
const LETTER = 8.4;
const LINE = 20;
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const escaped = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );
const short = (n: number) => String(Math.round(n * 10) / 10);
const COLOURS = [1, 2, 3, 4, 5].map((n) => `var(--mr-line-${n})`);

/** Only for a sketch without problems. */
export const drawSketch = (s: Sketch): Extract<Visual, { type: "illustration" }> => {
  const { width, height } = frameOf(s);
  const unit = Math.min((WIDE - 2 * EDGE) / width, 380 / height);
  const total = { w: WIDE, h: height * unit + 2 * EDGE };
  const left = (WIDE - width * unit) / 2;
  const at = ([x, y]: Spot): Spot => [left + x * unit, EDGE + (height - y) * unit];
  const path = (spots: readonly Spot[]) => spots.map((p) => at(p).map(short).join(",")).join(" ");
  const out: string[] = [
    `<rect x="${short(left)}" y="${EDGE}" width="${short(width * unit)}" height="${short(height * unit)}" fill="var(--mr-sunken)"/>`,
  ];
  /** Where a name should not lie, with how bad it would be. */
  const taken: (Box & { weight: number })[] = [];

  const values = s.grid.flat().map((v) => v.trim());
  const numbers = values.filter((v) => v !== "").map((v) => Number(v.replace(",", ".")));
  const counted = numbers.every((n) => Number.isFinite(n));
  const [low, high] = [Math.min(...numbers), Math.max(...numbers)];
  const kinds = [...new Set(values)].filter(Boolean);
  const tint = (value: string) => {
    if (!value) return { colour: "none", strength: 0 };
    if (!counted)
      return { colour: COLOURS[kinds.indexOf(value) % COLOURS.length]!, strength: 0.25 };
    const share = high > low ? (Number(value.replace(",", ".")) - low) / (high - low) : 0.5;
    return { colour: "var(--mr-line-6)", strength: 0.05 + 0.4 * share };
  };
  s.grid.forEach((row, r) =>
    row.forEach((cell, c) => {
      const value = cell.trim();
      const [x, y] = at([c, height - r]);
      const { colour, strength } = tint(value);
      out.push(
        `<rect x="${short(x)}" y="${short(y)}" width="${short(unit)}" height="${short(unit)}" fill="${colour}" fill-opacity="${short(strength * 100) === "0" ? 0 : strength.toFixed(2)}" stroke="var(--mr-rule)"/>`,
      );
      if (!value) return;
      const size = Math.min(16, (unit * 1.5) / value.length);
      out.push(
        `<text x="${short(x + unit / 2)}" y="${short(y + unit / 2 + size * 0.35)}" font-size="${short(size)}" text-anchor="middle">${escaped(value)}</text>`,
      );
      taken.push({ x: x + unit / 4, y: y + unit / 4, w: unit / 2, h: unit / 2, weight: 10 });
    }),
  );

  const colourOf = new Map(
    [...s.areas, ...s.circles, ...s.lines].map((x, i) => [x.label, COLOURS[i % COLOURS.length]!]),
  );
  const fill = s.grid.length ? 0.08 : 0.2;
  // The large ones first, so that a small one inside stays visible.
  const surfaces = shapesOf(s)
    .filter((x) => x.closed)
    .sort((a, b) => sizeOf(b) - sizeOf(a));
  for (const x of surfaces) {
    const colour = colourOf.get(x.label)!;
    out.push(
      `<polygon points="${path(x.corners)}" fill="${colour}" fill-opacity="${fill}" stroke="${colour}" stroke-width="3" stroke-linejoin="round"/>`,
    );
  }
  for (const x of s.lines) {
    const colour = colourOf.get(x.label)!;
    out.push(
      `<polyline points="${path(x.points)}" fill="none" stroke="${colour}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
    if (!x.arrow) continue;
    const [from, to] = [at(x.points.at(-2)!), at(x.points.at(-1)!)];
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const wing = (turn: number) =>
      [to[0] - 15 * Math.cos(angle + turn), to[1] - 15 * Math.sin(angle + turn)]
        .map(short)
        .join(",");
    out.push(
      `<polyline points="${wing(0.5)} ${to.map(short).join(",")} ${wing(-0.5)}" fill="none" stroke="${colour}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }
  for (const x of s.points) {
    const [cx, cy] = at(x.at);
    out.push(
      `<circle cx="${short(cx)}" cy="${short(cy)}" r="7" fill="currentColor" stroke="var(--mr-surface)" stroke-width="2"/>`,
    );
    taken.push({ x: cx - 9, y: cy - 9, w: 18, h: 18, weight: 6 });
  }
  for (const x of shapesOf(s).filter((y) => y.corners.length > 1))
    for (const [from, to] of sidesOf(x)) {
      const [a, b] = [at(from), at(to)];
      const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) || 1;
      for (let i = 0; i <= parts; i += 1)
        taken.push({
          x: a[0] + ((b[0] - a[0]) * i) / parts - 3,
          y: a[1] + ((b[1] - a[1]) * i) / parts - 3,
          w: 6,
          h: 6,
          weight: 1.5,
        });
    }

  /** Every name goes to the emptiest of a few places near its thing. The first ones are nicest. */
  const write = (label: string, places: Spot[]) => {
    const w = label.length * LETTER + 10;
    const boxes = places.map(([x, y]): Box => ({ x: x - w / 2, y: y - LINE / 2, w, h: LINE }));
    const cost = (b: Box, i: number) =>
      i * 6 +
      taken.reduce((sum, t) => sum + t.weight * shared(b, t), 0) +
      50 * (w * LINE - shared(b, { x: 2, y: 2, w: total.w - 4, h: total.h - 4 }));
    const best = boxes.reduce(
      (found, b, i) => (cost(b, i) < found.cost ? { b, cost: cost(b, i) } : found),
      { b: boxes[0]!, cost: Infinity },
    ).b;
    // Better cut a little into the frame than lose the end of a word.
    best.x = Math.max(2, Math.min(best.x, total.w - w - 2));
    taken.push({ ...best, weight: 12 });
    const colour = colourOf.get(label);
    out.push(
      `<rect x="${short(best.x)}" y="${short(best.y)}" width="${short(w)}" height="${LINE}" rx="4" fill="var(--mr-surface)" fill-opacity="0.9"${colour ? ` stroke="${colour}"` : ""}/>`,
      `<text x="${short(best.x + w / 2)}" y="${short(best.y + 15)}" font-size="15" font-weight="bold" text-anchor="middle">${escaped(label)}</text>`,
    );
  };
  const around = ([x, y]: Spot, label: string, gap: number): Spot[] => {
    const aside = (label.length * LETTER + 10) / 2 + gap;
    return [
      [x + aside, y],
      [x, y - LINE / 2 - gap],
      [x, y + LINE / 2 + gap],
      [x - aside, y],
      [x + aside, y - LINE],
      [x - aside, y - LINE],
      [x + aside, y + LINE],
      [x - aside, y + LINE],
    ];
  };
  for (const x of s.points) write(x.label, around(at(x.at), x.label, 11));
  for (const x of s.lines) {
    const spots = sidesOf({ label: x.label, corners: x.points, closed: false }).map(
      ([a, b]): Spot => at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
    );
    write(
      x.label,
      [...spots, at(x.points.at(-1)!)].flatMap((p) => around(p, x.label, 6)),
    );
  }
  // The small ones have the least room, so they choose first.
  for (const x of surfaces.toReversed()) {
    const spots = x.corners.map(at);
    const [xs, ys] = [spots.map((p) => p[0]), spots.map((p) => p[1])];
    const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const middle = (x1 + x2) / 2;
    const half = (x.label.length * LETTER + 10) / 2;
    // On a grid a name sits on the outline, between two rows of values.
    const onEdge: Spot[] = s.grid.length ? [y1, y2].map((y) => [middle, y]) : [];
    write(x.label, [
      ...onEdge,
      [middle, y1 + 16],
      [middle, y2 - 16],
      [middle, (y1 + y2) / 2],
      [middle, y1 - 13],
      [middle, y2 + 13],
      [x1 + half + 6, y1 + 16],
      [x2 - half - 6, y2 - 16],
      [x2 + half + 6, (y1 + y2) / 2],
      [x1 - half - 6, (y1 + y2) / 2],
    ]);
  }
  return {
    type: "illustration",
    svg: `<svg viewBox="0 0 ${WIDE} ${short(total.h)}">${out.join("")}</svg>`,
  };
};
